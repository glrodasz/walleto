import { isLocale, type Locale } from "../i18n/locale";

/**
 * Where the Auth0 SDK answers. The paths are the ones the app has always had,
 * so the callback URLs registered in Auth0 and every existing link keep working.
 * next.config.js repeats `login` and `profile` for the SDK's browser code
 * (a test keeps the two in step).
 */
export const AUTH_ROUTES = {
  login: "/api/auth/login",
  callback: "/api/auth/callback",
  logout: "/api/auth/logout",
  profile: "/api/auth/me",
} as const;

export const LOGIN_ERROR_PATH = "/login-error";

/** How a failed callback tells the middleware where to send the visitor; never leaves the server. */
export const LOGIN_ERROR_HEADER = "x-walleto-login-error";

/** Universal Login has no plain "pt", only its Brazilian and European variants. */
const AUTH0_UI_LOCALE: Record<Locale, string> = { en: "en", es: "es", pt: "pt-BR" };

/**
 * What a login link may ask for. The SDK would pass every query parameter on
 * to Auth0; only two are ours: `ui_locales` (the landing page sends it so
 * Universal Login speaks the landing's language) and `returnTo` (the page to
 * come back to, which the SDK keeps on this site). Anything else is dropped.
 */
export function loginQuery(query: URLSearchParams): URLSearchParams {
  const allowed = new URLSearchParams();
  const uiLocales = query.get("ui_locales");
  if (isLocale(uiLocales)) allowed.set("ui_locales", AUTH0_UI_LOCALE[uiLocales]);
  const returnTo = query.get("returnTo");
  if (returnTo) allowed.set("returnTo", returnTo);
  return allowed;
}

/** Sign-in failures the visitor can do something about; the rest are ours. */
const VISITOR_ERRORS = new Set(["missing_state", "invalid_state", "authorization_error"]);

/**
 * Where a failed sign-in lands. The page only gets a short code, so a crafted
 * link can't make it show text of someone else's choosing.
 */
export function loginErrorPath(errorCode: string | undefined): string {
  const status = errorCode && VISITOR_ERRORS.has(errorCode) ? 400 : 500;
  return `${LOGIN_ERROR_PATH}?reason=auth_${status}`;
}
