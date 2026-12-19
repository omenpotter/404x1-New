// App parameters for the Base44 client.
//
// The stock Base44 template read every parameter from the page URL first and saved it to
// localStorage, so a crafted link such as `/?app_base_url=https://evil.example` or
// `/?access_token=<attacker token>` changed where the app sent its requests (or whose session
// it used) on that visit and every later one. In a production build:
//   - app_base_url and functions_version are never taken from the URL (build env / defaults only),
//     and neither is app_id when the build sets VITE_BASE44_APP_ID;
//   - access_token is taken from the URL only on the platform-login callback page, kept in memory
//     for that page load and never written to storage; anywhere else it is stripped from the URL
//     before the SDK can read and persist it.
// Dev and preview builds keep the template behaviour so the Base44 editor and local tooling work.

// Pages that send the visitor to the Base44 platform login and expect `?access_token=` back.
// OAuthConsent is the only one: it builds its own returnTo (see src/pages/OAuthConsent.jsx).
export const LOGIN_CALLBACK_PATHS = ['/oauthconsent'];

const URL_ONLY_IN_DEV = new Set(['app_base_url', 'functions_version']);

const toSnakeCase = (str) => str.replace(/([A-Z])/g, '_$1').toLowerCase();

export function isLoginCallbackPath(pathname) {
	const p = String(pathname || '').toLowerCase().replace(/\/+$/, '');
	return LOGIN_CALLBACK_PATHS.includes(p);
}

function stripParam(win, paramName) {
	const urlParams = new URLSearchParams(win.location.search);
	if (!urlParams.has(paramName)) return;
	urlParams.delete(paramName);
	const query = urlParams.toString();
	const newUrl = `${win.location.pathname}${query ? `?${query}` : ''}${win.location.hash}`;
	try {
		win.history.replaceState(win.history.state, win.document?.title || '', newUrl);
	} catch {
		/* history unavailable: nothing else reads the param in that case */
	}
}

function safeStorage(win) {
	try {
		return win.localStorage || null;
	} catch {
		return null;
	}
}

/**
 * Resolve the app parameters. Exported (with injectable window/env/production flag) so the
 * production rules can be tested without a production build.
 * @param {{ win?: any, env?: Record<string, any>, production?: boolean }} [opts]
 */
export function resolveAppParams({ win, env = {}, production = false } = {}) {
	if (!win) {
		return {
			appId: env.VITE_BASE44_APP_ID,
			token: null,
			fromUrl: undefined,
			functionsVersion: env.VITE_BASE44_FUNCTIONS_VERSION,
			appBaseUrl: env.VITE_BASE44_APP_BASE_URL,
		};
	}
	const storage = safeStorage(win);
	const store = {
		get: (k) => { try { return storage ? storage.getItem(k) : null; } catch { return null; } },
		set: (k, v) => { try { storage?.setItem(k, v); } catch { /* storage denied */ } },
		remove: (k) => { try { storage?.removeItem(k); } catch { /* storage denied */ } },
	};

	const getAppParamValue = (paramName, { defaultValue = undefined, removeFromUrl = false } = {}) => {
		const storageKey = `base44_${toSnakeCase(paramName)}`;
		const urlParams = new URLSearchParams(win.location.search);
		let searchParam = urlParams.get(paramName);
		if (removeFromUrl) stripParam(win, paramName);
		// app_id is pinned too once the build knows it; a build without one still needs the URL.
		if (production && (URL_ONLY_IN_DEV.has(paramName) || (paramName === 'app_id' && defaultValue))) {
			// Never from the URL, and drop anything an older build saved from one.
			searchParam = null;
			store.remove(storageKey);
			if (defaultValue) return defaultValue;
			return null;
		}
		if (searchParam) {
			store.set(storageKey, searchParam);
			return searchParam;
		}
		if (defaultValue) {
			store.set(storageKey, defaultValue);
			return defaultValue;
		}
		const storedValue = store.get(storageKey);
		if (storedValue) return storedValue;
		return null;
	};

	const getToken = () => {
		if (!production) return getAppParamValue('access_token', { removeFromUrl: true });
		const fromUrl = new URLSearchParams(win.location.search).get('access_token');
		// Always strip it, before the SDK's own getAccessToken() can read and persist it.
		stripParam(win, 'access_token');
		if (fromUrl && isLoginCallbackPath(win.location.pathname)) {
			// In memory for this page load only: the SDK uses a passed token without storing it.
			return fromUrl;
		}
		return store.get('base44_access_token') || null;
	};

	if (getAppParamValue('clear_access_token') === 'true') {
		store.remove('base44_access_token');
		store.remove('token');
	}
	return {
		appId: getAppParamValue('app_id', { defaultValue: env.VITE_BASE44_APP_ID }),
		token: getToken(),
		fromUrl: getAppParamValue('from_url', { defaultValue: win.location.href }),
		functionsVersion: getAppParamValue('functions_version', { defaultValue: env.VITE_BASE44_FUNCTIONS_VERSION }),
		appBaseUrl: getAppParamValue('app_base_url', { defaultValue: env.VITE_BASE44_APP_BASE_URL }),
	};
}

export const appParams = resolveAppParams({
	win: typeof window === 'undefined' ? undefined : window,
	env: {
		// Literal `import.meta.env.X` reads so Vite replaces them statically.
		VITE_BASE44_APP_ID: import.meta.env.VITE_BASE44_APP_ID,
		VITE_BASE44_FUNCTIONS_VERSION: import.meta.env.VITE_BASE44_FUNCTIONS_VERSION,
		VITE_BASE44_APP_BASE_URL: import.meta.env.VITE_BASE44_APP_BASE_URL,
	},
	// PROD is a boolean that Vite replaces statically; String() keeps the type checker happy.
	production: String(import.meta.env.PROD) === 'true',
});
