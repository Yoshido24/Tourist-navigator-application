// Tourist booking submission feature. Bookings go through the secure-api Edge Function,
// which checks reCAPTCHA and the agreement before saving.
(function () {
  const captchaEnabled = typeof RECAPTCHA_ENABLED !== 'undefined' && RECAPTCHA_ENABLED;
  const captchaWidgetIds = new Map();
  let captchaScriptPromise = null;

  function loadCaptcha() {
    if (!captchaEnabled || typeof RECAPTCHA_SITE_KEY === 'undefined' || RECAPTCHA_SITE_KEY.startsWith('REPLACE_')) {
      return Promise.resolve(null);
    }
    if (!captchaScriptPromise) {
      captchaScriptPromise = new Promise((resolve, reject) => {
        window.onRecaptchaLoaded = () => resolve(window.grecaptcha);
        const script = document.createElement('script');
        script.src = 'https://www.google.com/recaptcha/api.js?onload=onRecaptchaLoaded&render=explicit';
        script.async = true;
        script.onerror = reject;
        document.head.appendChild(script);
      });
    }
    return captchaScriptPromise;
  }

  async function renderCaptcha(containerId) {
    const container = document.getElementById(containerId);
    if (!container || captchaWidgetIds.has(containerId)) return;
    if (!captchaEnabled) return;
    if (typeof RECAPTCHA_SITE_KEY === 'undefined' || RECAPTCHA_SITE_KEY.startsWith('REPLACE_')) {
      container.textContent = 'Human verification is not configured yet. Set RECAPTCHA_SITE_KEY in supabase.public.js.';
      return;
    }
    try {
      const grecaptcha = await loadCaptcha();
      if (grecaptcha) captchaWidgetIds.set(containerId, grecaptcha.render(container, { sitekey: RECAPTCHA_SITE_KEY }));
    } catch (error) {
      console.warn('Unable to load human verification.', error);
    }
  }

  async function getCaptchaToken(containerId) {
    await renderCaptcha(containerId);
    const widgetId = captchaWidgetIds.get(containerId);
    return captchaEnabled && widgetId !== undefined ? window.grecaptcha.getResponse(widgetId) : '';
  }

  function resetCaptcha(containerId) {
    const widgetId = captchaWidgetIds.get(containerId);
    if (widgetId !== undefined) window.grecaptcha.reset(widgetId);
  }

  function setupBookingFeature(state) {
    const form = document.getElementById('booking-form');
    if (!form || form.dataset.featureBound === 'true') return;

    form.dataset.featureBound = 'true';
    const emailEnabled = typeof GUIDE_NOTIFICATION_ENABLED !== 'undefined' && GUIDE_NOTIFICATION_ENABLED === true;
    const emailVerification = document.getElementById('booking-email-verification');
    emailVerification.hidden = !emailEnabled;
    emailVerification.disabled = !emailEnabled;
    const emailField = document.getElementById('booking-email');
    const codeField = document.getElementById('booking-code');
    const sendCodeButton = document.getElementById('booking-send-code');
    const codeStatus = document.getElementById('booking-code-status');
    const guideSelect = document.getElementById('guide');
    let challengedEmail = '';
    
    // Populate guides dropdown
    if (guideSelect && state?.guides) {
      const guides = Array.isArray(state.guides) ? state.guides : [];
      guides.forEach((guide) => {
        const option = document.createElement('option');
        option.value = guide.id;
        option.textContent = guide.name || `Guide (${guide.id})`;
        guideSelect.appendChild(option);
      });
    }
    
    // Setup booking export
    const exportContainer = document.getElementById('user-booking-export');
    if (exportContainer) {
      try {
        window.BookingHistoryExport?.setup?.({ containerId: 'user-booking-export', isTourist: true });
        exportContainer.hidden = false;
      } catch (error) {
        console.warn('Booking export not available:', error);
      }
    }
    
    const resetCode = () => {
      challengedEmail = '';
      codeField.value = '';
      if (codeStatus) codeStatus.hidden = true;
    };
    emailField.addEventListener('input', resetCode);
    sendCodeButton.addEventListener('click', async () => {
      const email = emailField.value.trim().toLowerCase();
      const errorBox = document.getElementById('booking-error');
      resetCode();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
        errorBox.textContent = 'Enter a valid email address first.';
        errorBox.hidden = false;
        return;
      }
      sendCodeButton.disabled = true;
      try {
        const { error } = await supabaseClient.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
        if (error) throw error;
        if (emailField.value.trim().toLowerCase() !== email) return;
        challengedEmail = email;
        errorBox.hidden = true;
        if (codeStatus) {
          codeStatus.textContent = 'Check your email for the six-digit code.';
          codeStatus.hidden = false;
        }
      } catch (error) {
        errorBox.textContent = error.message || 'Could not send the email code. Please try again.';
        errorBox.hidden = false;
      } finally {
        sendCodeButton.disabled = false;
      }
    });
    renderCaptcha('booking-captcha');

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!(appState?.attractions || []).length) return;

      const success = document.getElementById('booking-success');
      const errorBox = document.getElementById('booking-error');
      const submitButton = form.querySelector('[type="submit"]');
      const fail = (text) => {
        if (errorBox) {
          errorBox.textContent = text;
          errorBox.hidden = false;
        }
        if (success) success.hidden = true;
      };
      if (errorBox) errorBox.hidden = true;

      if (!form.elements.terms?.checked) {
        fail('Please accept the Terms of Use and Privacy Notice.');
        return;
      }
      const booking = createBookingFromForm(form);
      const selectedAttraction = appState.attractions.find((item) => item.id === booking.attractionId);
      if (!selectedAttraction?.barangay_id) {
        fail('Bookings are paused until this attraction has an assigned barangay.');
        return;
      }
      const email = emailField.value.trim().toLowerCase();
      if (emailEnabled && (!challengedEmail || challengedEmail !== email || !/^\d{6}$/.test(codeField.value.trim()))) {
        fail('Request an email code and enter all six digits.');
        return;
      }
      const captchaToken = await getCaptchaToken('booking-captcha');
      if (captchaEnabled && !captchaToken) {
        fail('Please complete the human verification.');
        return;
      }

      submitButton.disabled = true;
      let data;
      let error;
      try {
        ({ data, error } = await supabaseClient.functions.invoke('secure-api', {
          body: {
            action: 'create-booking',
            booking,
            ...(emailEnabled ? { email, verificationCode: codeField.value.trim() } : {}),
            ...(captchaEnabled ? { captchaToken } : {}),
            termsAccepted: true
          }
        }));
      } catch (requestError) {
        error = requestError;
      } finally {
        submitButton.disabled = false;
        resetCaptcha('booking-captcha');
        resetCode();
      }

      if (error || !data?.ok) {
        const details = await error?.context?.json?.().catch(() => null);
        fail(details?.error || data?.error || 'We could not save your booking. Please try again.');
        return;
      }

      if (success) {
        success.textContent = emailEnabled
          ? 'Booking request sent. Guide contact emails are temporarily unavailable; please contact the barangay for details.'
          : 'Booking request sent. The barangay admin will review your request.';
        success.hidden = false;
      }
      form.reset();
      if (selectedAttraction) {
        window.UserAttractionsFeature?.select?.(selectedAttraction);
      }
    });
  }

  window.UserBookingFeature = {
    setup: setupBookingFeature,
    renderCaptcha,
    getCaptchaToken,
    resetCaptcha,
    captchaEnabled
  };
})();
