function setupGuideLoginForm() {
  const loginForm = document.getElementById('guide-auth-login-form');
  const message = document.getElementById('guide-auth-login-message');
  const emailInput = document.getElementById('guide-auth-email');
  const cachedLoginInfo = document.getElementById('cached-login-info');
  const cachedEmailsSuggestions = document.getElementById('cached-emails-suggestions');
  
  const showMessage = (text, isError = true) => {
    message.textContent = text;
    message.classList.toggle('error-message', isError);
    message.hidden = false;
  };

  if (!supabaseClient) {
    showMessage('The service is not configured. Please contact the Tourism Office.');
    return;
  }
  if (!window.EmailOtpLogin) {
    showMessage('Email verification did not load. Refresh the page and try again.');
    return;
  }

  // Setup cached email suggestions
  if (window.UserCache && cachedEmailsSuggestions) {
    window.UserCache.setupCachedEmailSuggestions(
      emailInput,
      cachedEmailsSuggestions,
      async (email) => {
        // When user selects a cached email, attempt quick login
        await attemptQuickLogin(email);
      }
    );
  }

  // Show cached login info if there are cached emails
  if (window.userCache && cachedLoginInfo) {
    const cachedEmails = window.userCache.getCachedEmails();
    cachedLoginInfo.hidden = cachedEmails.length === 0;
    
    const closeBtn = cachedLoginInfo.querySelector('.cached-login-info-close');
    closeBtn?.addEventListener('click', (e) => {
      e.preventDefault();
      cachedLoginInfo.hidden = true;
    });
  }

  async function attemptQuickLogin(email) {
    try {
      const session = await window.AutoLogin.attemptCachedAutoLogin(supabaseClient, email);
      if (session) {
        // Verify guide approval before redirecting
        const { data: guide, error } = await supabaseClient
          .from('guides')
          .select('id, status')
          .eq('auth_user_id', session.user.id)
          .maybeSingle();
        
        if (error) throw error;
        if (guide?.status !== 'Approved') {
          await supabaseClient.auth.signOut();
          window.userCache?.clearSession(email);
          showMessage('Your guide application has not been approved by Admin.');
          return;
        }
        
        // Success! Redirect to dashboard
        window.location.href = 'guide.html';
      } else {
        // No cached session, proceed with normal OTP flow
        emailInput.value = email;
        loginForm.dispatchEvent(new Event('submit'));
      }
    } catch (error) {
      console.error('Quick login failed:', error);
      showMessage('Login failed. Please try again.');
    }
  }

  window.EmailOtpLogin.setup({
    client: supabaseClient,
    form: loginForm,
    emailInput,
    codeGroup: document.getElementById('guide-auth-otp-group'),
    codeInput: document.getElementById('guide-auth-code'),
    submitButton: document.getElementById('guide-auth-login-submit'),
    resetButton: document.getElementById('guide-auth-change-email'),
    message,
    onVerified: async (session) => {
      const email = emailInput.value.trim().toLowerCase();
      
      // Only guides that Admin approved have a row in public.guides (RLS exposes just their own).
      const { data: guide, error } = await supabaseClient
        .from('guides')
        .select('id, status')
        .eq('auth_user_id', session.user.id)
        .maybeSingle();
      if (error) throw error;
      if (guide?.status !== 'Approved') {
        await supabaseClient.auth.signOut();
        window.userCache?.clearSession(email);
        showMessage('Your guide application has not been approved by Admin.');
        return;
      }
      window.location.href = 'guide.html';
    }
  });

  document.getElementById('guide-auth-reset')?.addEventListener('click', async () => {
    const email = emailInput.value.trim();
    if (!email) {
      showMessage('Enter your email address first.');
      return;
    }
    await supabaseClient?.auth.resetPasswordForEmail(email, {
      redirectTo: new URL('guide-login.html', window.location.href).href
    });
    showMessage('If that email is registered, a password reset link has been sent.', false);
  });
}

document.addEventListener('DOMContentLoaded', () => {
  setupGuideLoginForm();
  supabaseClient?.auth.onAuthStateChange(async (event) => {
    if (event !== 'PASSWORD_RECOVERY') return;
    const next = window.prompt('Enter a new password (8+ characters with letters and numbers):') || '';
    if (next.length < 8 || !/[A-Za-z]/.test(next) || !/\d/.test(next)) {
      window.alert('Password not changed. It must have 8+ characters with letters and numbers.');
      await supabaseClient.auth.signOut();
      return;
    }
    const { error } = await supabaseClient.auth.updateUser({ password: next });
    await supabaseClient.auth.signOut();
    window.alert(error ? error.message : 'Password updated. Please log in.');
  });
});
