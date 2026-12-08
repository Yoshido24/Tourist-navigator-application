function setupGuideSignupForm() {
  const applicationForm = document.getElementById('guide-auth-application-form');
  if (!applicationForm) return;
  const message = document.getElementById('guide-auth-application-message');
  const existingUser = document.getElementById('guide-existing-user');
  const barangaySelect = document.getElementById('guide-auth-barangay');
  const emailEnabled = typeof GUIDE_NOTIFICATION_ENABLED !== 'undefined' && GUIDE_NOTIFICATION_ENABLED === true;
  document.getElementById('guide-existing-user-option').hidden = !emailEnabled;
  existingUser.disabled = !emailEnabled;
  
  // Populate barangays
  if (barangaySelect && appState?.barangays) {
    const barangays = Array.isArray(appState.barangays) ? appState.barangays : [];
    barangays.forEach((barangay) => {
      const option = document.createElement('option');
      option.value = barangay.id;
      option.textContent = barangay.name || barangay.id;
      barangaySelect.appendChild(option);
    });
  }
  
  const emailField = document.getElementById('guide-auth-email');
  const codeField = document.getElementById('guide-existing-code');
  const sendCodeButton = document.getElementById('guide-send-code');
  let challengedEmail = '';
  const showMessage = (text, isError) => {
    message.textContent = text;
    message.classList.toggle('error-message', Boolean(isError));
    message.hidden = false;
  };
  const resetCode = () => { challengedEmail = ''; codeField.value = ''; };
  const updateApplicationMode = () => {
    resetCode();
    document.getElementById('guide-password-fields').hidden = existingUser.checked;
    document.getElementById('guide-existing-email-fields').hidden = !existingUser.checked;
    document.getElementById('guide-auth-password-application').required = !existingUser.checked;
    document.getElementById('guide-auth-password-confirm').required = !existingUser.checked;
    codeField.required = existingUser.checked;
  };
  existingUser.addEventListener('change', updateApplicationMode);
  emailField.addEventListener('input', resetCode);
  sendCodeButton.addEventListener('click', async () => {
    const email = emailField.value.trim().toLowerCase();
    resetCode();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      showMessage('Enter a valid email address first.', true);
      return;
    }
    sendCodeButton.disabled = true;
    try {
      if (!supabaseClient) throw new Error('The service is not configured. Please contact the Tourism Office.');
      const { error } = await supabaseClient.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
      if (error) throw error;
      if (existingUser.checked && emailField.value.trim().toLowerCase() === email) {
        challengedEmail = email;
        showMessage('Check your email for the six-digit code.', false);
      }
    } catch (error) {
      showMessage(error.message || 'Could not send the email code. Please try again.', true);
    } finally {
      sendCodeButton.disabled = false;
    }
  });
  applicationForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submitButton = applicationForm.querySelector('[type="submit"]');

    const data = new FormData(applicationForm);
    if (!data.get('terms')) {
      showMessage('You must accept the Terms, Privacy Notice and Guide Code of Conduct.', true);
      return;
    }
    if (!data.get('barangay')) {
      showMessage('Please select a barangay to serve.', true);
      return;
    }
    if (!supabaseClient) {
      showMessage('The service is not configured. Please contact the Tourism Office.', true);
      return;
    }
    if (existingUser.checked) {
      const email = String(data.get('email') || '').trim().toLowerCase();
      const verificationCode = String(data.get('verificationCode') || '').trim();
      if (!challengedEmail || challengedEmail !== email || !/^\d{6}$/.test(verificationCode)) {
        showMessage('Request an email code and enter all six digits.', true);
        return;
      }
      const fields = ['name', 'specialty', 'contact', 'address', 'idNumber', 'experience', 'availability', 'barangay', 'interviewDate', 'interviewTime'];
      submitButton.disabled = true;
      try {
        const { data: result, error } = await supabaseClient.functions.invoke('local-accounts', {
          body: {
            action: 'register-guide-existing-user', email, verificationCode, termsAccepted: true,
            ...Object.fromEntries(fields.map((field) => [field, String(data.get(field) || '').trim()]))
          }
        });
        if (error || !result?.ok) {
          const details = await error?.context?.json?.().catch(() => null);
          throw new Error(details?.error || result?.error || 'Could not submit your application.');
        }
        applicationForm.reset();
        updateApplicationMode();
        showMessage('Application submitted. Wait for Admin approval before logging in.', false);
      } catch (error) {
        showMessage(error.message || 'Could not submit your application. Please try again.', true);
      } finally {
        submitButton.disabled = false;
        resetCode();
      }
      return;
    }
    const password = String(data.get('password') || '');
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      showMessage('Use a password with at least 8 characters, including letters and numbers.', true);
      return;
    }
    if (password !== data.get('confirmPassword')) {
      showMessage('Passwords do not match.', true);
      return;
    }
    submitButton.disabled = true;
    try {
      const { data: result, error } = await supabaseClient.auth.signUp({
        email: String(data.get('email') || '').trim(),
        password,
        options: {
          emailRedirectTo: new URL('guide-login.html', window.location.href).href,
          data: {
            account_type: 'guide',
            terms_accepted: 'true',
            name: data.get('name'),
            specialty: data.get('specialty'),
            contact: data.get('contact'),
            address: data.get('address'),
            idNumber: data.get('idNumber'),
            experience: data.get('experience'),
            availability: data.get('availability'),
            interviewDate: data.get('interviewDate'),
            interviewTime: data.get('interviewTime')
          }
        }
      });
      if (error) throw error;
      if (!result?.user) throw new Error('Could not confirm your application was submitted. Please try again.');
      if (Array.isArray(result.user.identities) && result.user.identities.length === 0) {
        showMessage(emailEnabled
          ? 'Application not submitted. If you already used this email for a tourist booking, select the existing email option and request a code.'
          : 'Application not submitted. If an account already exists for this email, contact the Tourism Office.', true);
        return;
      }
      applicationForm.reset();
      showMessage('Application submitted. Confirm your email using the link we sent, then wait for Admin approval before logging in.', false);
    } catch (error) {
      showMessage(error.message || 'Sign up failed. Please try again.', true);
    } finally {
      submitButton.disabled = false;
    }
  });
}

document.addEventListener('DOMContentLoaded', setupGuideSignupForm);
