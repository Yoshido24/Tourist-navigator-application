const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

const SUPER_ADMIN_ROLES = ['admin', 'municipal_super_admin'];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^[\d\-\+\(\)\s]{7,20}$/;

const jsonResponse = (body, status) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' }
});
const fail = (status, error) => ({ status, error });

const isText = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const isOptionalText = (value, max) => value === undefined || value === null || (typeof value === 'string' && value.length <= max);
const isValidPhone = (value) => value === undefined || value === null || (typeof value === 'string' && PHONE_PATTERN.test(value.trim()));
function validateCredentials(body) {
  if (typeof body.email !== 'string' || body.email.length > 254 || !EMAIL_PATTERN.test(body.email.trim())) {
    return 'Please enter a valid email address.';
  }
  if (typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 72) {
    return 'Password must be between 8 and 72 characters.';
  }
  return null;
}

export function createLocalAccountsHandler({ env, fetchImpl = fetch, now = () => new Date() }) {
  const base = env.SUPABASE_URL;
  const serviceHeaders = {
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    'Content-Type': 'application/json'
  };

  const rest = (table, { method = 'GET', query = {}, body, prefer } = {}) => {
    const url = new URL(`${base}/rest/v1/${table}`);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
    return fetchImpl(url, {
      method,
      headers: prefer ? { ...serviceHeaders, Prefer: prefer } : serviceHeaders,
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  };
  const inList = (ids) => `in.(${ids.map((id) => `"${id.replaceAll('"', '')}"`).join(',')})`;
  const deleteUser = (userId) => fetchImpl(`${base}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
    headers: serviceHeaders
  }).catch(() => null);

  async function barangaysExist(ids) {
    const response = await rest('barangays', { query: { select: 'id', id: inList(ids) } });
    if (!response.ok) throw new Error(`barangay lookup HTTP ${response.status}`);
    return (await response.json()).length === new Set(ids).size;
  }

  async function verifyEmailCode(body) {
    if (!env.SUPABASE_ANON_KEY) {
      console.error('Local accounts function is missing the Supabase anon key.');
      return fail(500, 'Account service is not configured.');
    }
    const email = body.email.trim().toLowerCase();
    const response = await fetchImpl(`${base}/auth/v1/verify`, {
      method: 'POST',
      headers: {
        apikey: env.SUPABASE_ANON_KEY,
        Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ email, token: body.verificationCode, type: 'email' })
    });
    if (!response.ok) {
      if (response.status === 429 || response.status >= 500) {
        return fail(503, 'Email verification is temporarily unavailable. Please try again later.');
      }
      return fail(400, 'The verification code is incorrect or expired. Request a new code.');
    }
    const { user } = await response.json();
    if (!user?.id || !user.email_confirmed_at || typeof user.email !== 'string' ||
        user.email.trim().toLowerCase() !== email) {
      return fail(400, 'The verified email does not match your application.');
    }
    return { user, email };
  }

  async function createAdmin(body, authorization, barangayAdmin) {
    const token = /^Bearer\s+(.+)$/i.exec(authorization || '')?.[1];
    if (!token) return fail(401, 'Please sign in as a Municipal Super Admin.');

    const callerResponse = await fetchImpl(`${base}/auth/v1/user`, {
      headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${token}` }
    });
    if (!callerResponse.ok) return fail(401, 'Your session is not valid. Please sign in again.');
    const caller = await callerResponse.json();
    if (!SUPER_ADMIN_ROLES.includes(caller?.app_metadata?.role)) {
      return fail(403, 'Only a Municipal Super Admin can create admin accounts.');
    }

    const credentialError = validateCredentials(body);
    if (credentialError) return fail(400, credentialError);
    if (!isOptionalText(body.name, 120)) return fail(400, 'Name must be 120 characters or fewer.');
    const ids = body.barangayIds;
    if (barangayAdmin) {
      if (!Array.isArray(ids) || ids.length < 1 || ids.length > 50 || !ids.every((id) => isText(id, 100)) ||
          new Set(ids).size !== ids.length) {
        return fail(400, 'Choose at least one barangay, without duplicates.');
      }
      if (!(await barangaysExist(ids))) return fail(400, 'One or more barangays do not exist.');

      const coveredResponse = await rest('barangay_admin_assignments', {
        query: { select: 'barangay_id', barangay_id: inList(ids) }
      });
      if (!coveredResponse.ok) throw new Error(`assignment lookup HTTP ${coveredResponse.status}`);
      if ((await coveredResponse.json()).length) {
        return fail(409, 'A selected barangay already has a Barangay Admin.');
      }
    }

    const userResponse = await fetchImpl(`${base}/auth/v1/admin/users`, {
      method: 'POST',
      headers: serviceHeaders,
      body: JSON.stringify({
        email: body.email.trim(),
        password: body.password,
        email_confirm: true,
        app_metadata: { role: barangayAdmin ? 'barangay_admin' : 'municipal_super_admin' },
        user_metadata: { name: (body.name || '').trim() }
      })
    });
    if (!userResponse.ok) return fail(userResponse.status === 422 ? 409 : 502, 'That account could not be created. The email may already be in use.');
    const { id: userId } = await userResponse.json();
    if (!barangayAdmin) return { status: 200, body: { ok: true, userId } };

    const assignResponse = await rest('barangay_admin_assignments', {
      method: 'POST',
      prefer: 'return=minimal',
      body: ids.map((barangay_id) => ({ barangay_id, auth_user_id: userId }))
    });
    if (!assignResponse.ok) {
      await deleteUser(userId);
      return assignResponse.status === 409
        ? fail(409, 'A selected barangay already has a Barangay Admin.')
        : fail(502, 'The barangay assignment could not be saved.');
    }
    return { status: 200, body: { ok: true, userId } };
  }

  async function registerResortManager(body) {
    const resort = body.resort;
    if (body.termsAccepted !== true) return fail(400, 'Please accept the Terms of Use and Privacy Notice.');
    if (typeof body.email !== 'string' || body.email.length > 254 || !EMAIL_PATTERN.test(body.email.trim()) ||
        typeof body.verificationCode !== 'string' || !/^\d{6}$/.test(body.verificationCode)) {
      return fail(400, 'Enter your email and the six-digit verification code.');
    }
    if (!isText(body.name, 120) || !isOptionalText(body.contact, 30) || !isValidPhone(body.contact)) return fail(400, 'Please check your name and contact number.');
    if (!resort || typeof resort !== 'object' || Array.isArray(resort) ||
        !isText(resort.name, 120) || !isText(resort.barangayId, 100) ||
        !isOptionalText(resort.description, 2000) || !isOptionalText(resort.address, 240) ||
        !isOptionalText(resort.contact, 30) || !isValidPhone(resort.contact)) {
      return fail(400, 'Please check the resort details.');
    }
    if (resort.services !== undefined && (!Array.isArray(resort.services) || resort.services.length)) {
      return fail(400, 'Add services in your dashboard after your account is approved.');
    }
    const images = Array.isArray(resort.images) ? resort.images : [];
    if (images.length > 10 || !images.every((image) => typeof image === 'string' && image.length <= 2048)) {
      return fail(400, 'Please check the resort images.');
    }
    if (!(await barangaysExist([resort.barangayId]))) return fail(400, 'Please choose a valid barangay.');

    const verified = await verifyEmailCode(body);
    if (verified.error) return verified;
    const { user, email } = verified;

    const [managerResponse, existingResponse] = await Promise.all([
      rest('resort_managers', { query: { select: 'auth_user_id', auth_user_id: `eq.${user.id}` } }),
      rest('resort_manager_applications', { query: { select: 'status', auth_user_id: `eq.${user.id}` } })
    ]);
    if (!managerResponse.ok || !existingResponse.ok) {
      throw new Error('Owner account lookup failed.');
    }
    if ((await managerResponse.json()).length || (await existingResponse.json()).length) {
      return fail(409, 'An owner account or application already exists. Contact the Municipal Admin.');
    }

    const applicationResponse = await rest('resort_manager_applications', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        auth_user_id: user.id,
        email,
        name: body.name.trim(),
        contact: (body.contact || '').trim(),
        terms_accepted_at: now().toISOString(),
        resort: {
          barangayId: resort.barangayId,
          name: resort.name.trim(),
          description: (resort.description || '').trim(),
          address: (resort.address || '').trim(),
          contact: (resort.contact || body.contact || '').trim(),
          images,
          services: []
        },
        status: 'Pending'
      }
    });
    if (!applicationResponse.ok) {
      if (applicationResponse.status === 409) {
        return fail(409, 'An application already exists for this account. Contact the Municipal Admin.');
      }
      return fail(502, 'We could not save your registration. Request a new code and try again.');
    }
    return { status: 200, body: { ok: true } };
  }

  async function registerGuideExistingUser(body) {
    if (body.termsAccepted !== true || typeof body.email !== 'string' || body.email.length > 254 ||
        !EMAIL_PATTERN.test(body.email.trim()) || typeof body.verificationCode !== 'string' ||
        !/^\d{6}$/.test(body.verificationCode)) {
      return fail(400, 'Accept the terms and enter your email verification code.');
    }
    const fields = [
      ['name', 120], ['specialty', 120], ['contact', 30], ['address', 240],
      ['idNumber', 60], ['experience', 1000], ['availability', 120]
    ];
    const interviewDate = typeof body.interviewDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.interviewDate)
      ? Date.parse(`${body.interviewDate}T00:00:00Z`) : NaN;
    if (!fields.every(([key, max]) => isText(body[key], max)) ||
        !Number.isFinite(interviewDate) || body.interviewDate.startsWith('0000-') ||
        new Date(interviewDate).toISOString().slice(0, 10) !== body.interviewDate ||
        typeof body.interviewTime !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(body.interviewTime)) {
      return fail(400, 'Please check the guide application details.');
    }
    const verified = await verifyEmailCode(body);
    if (verified.error) return verified;
    const { user, email } = verified;
    if (['admin', 'municipal_super_admin', 'barangay_admin'].includes(user.app_metadata?.role)) {
      return fail(409, 'Use a separate email for a guide application.');
    }
    const [guideResponse, managerResponse, ownerApplicationResponse] = await Promise.all([
      rest('guides', { query: { select: 'id', auth_user_id: `eq.${user.id}` } }),
      rest('resort_managers', { query: { select: 'auth_user_id', auth_user_id: `eq.${user.id}` } }),
      rest('resort_manager_applications', { query: { select: 'status', auth_user_id: `eq.${user.id}` } })
    ]);
    if (!guideResponse.ok || !managerResponse.ok || !ownerApplicationResponse.ok) {
      throw new Error('Guide account lookup failed.');
    }
    if ((await guideResponse.json()).length || (await managerResponse.json()).length ||
        (await ownerApplicationResponse.json()).length) {
      return fail(409, 'An application or staff account already exists for this email.');
    }
    const application = Object.fromEntries(fields.map(([key]) => [key, body[key].trim()]));
    const response = await rest('guides', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        id: `guide-application-${user.id}`, auth_user_id: user.id, email,
        ...application, interviewDate: body.interviewDate, interviewTime: body.interviewTime,
        interviewLocation: 'Montalban Tourism Office', status: 'Pending', terms_accepted_at: now().toISOString()
      }
    });
    if (!response.ok) {
      return response.status === 409
        ? fail(409, 'A guide application already exists for this email.')
        : fail(502, 'We could not save your application. Request a new code and try again.');
    }
    return { status: 200, body: { ok: true } };
  }

  return async (request) => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 200, headers: corsHeaders });
    if (request.method !== 'POST') return jsonResponse({ ok: false, error: 'Method not allowed.' }, 405);

    let body;
    try {
      const text = await request.text();
      if (new TextEncoder().encode(text).length > 65_536) {
        return jsonResponse({ ok: false, error: 'Request is too large.' }, 413);
      }
      body = JSON.parse(text);
    } catch {
      return jsonResponse({ ok: false, error: 'Request must contain valid JSON.' }, 400);
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return jsonResponse({ ok: false, error: 'Request is invalid.' }, 400);
    }
    if (!base || !env.SUPABASE_SERVICE_ROLE_KEY) {
      console.error('Local accounts function is missing required server secrets.');
      return jsonResponse({ ok: false, error: 'Account service is not configured.' }, 500);
    }

    try {
      let result;
      if (body.action === 'create-barangay-admin' || body.action === 'create-municipal-admin') {
        result = await createAdmin(body, request.headers.get('Authorization'), body.action === 'create-barangay-admin');
      } else if (body.action === 'register-resort-manager') {
        result = await registerResortManager(body);
      } else if (body.action === 'register-guide-existing-user') {
        result = await registerGuideExistingUser(body);
      } else {
        result = fail(400, 'Unsupported account request.');
      }
      return jsonResponse(result.error ? { ok: false, error: result.error } : result.body, result.status);
    } catch (error) {
      console.error('Local accounts request failed.', error);
      return jsonResponse({ ok: false, error: 'Account service is temporarily unavailable.' }, 502);
    }
  };
}
