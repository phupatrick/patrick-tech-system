import {betterAuth} from "better-auth";
import {db, databaseAvailable} from "./db.js";

const productionSite = "https://patrick-tech-system.vercel.app";
export const appOrigin = new URL(process.env.PTC_APP_ORIGIN ||
  (process.env.VERCEL ? productionSite : "http://127.0.0.1:4317")).origin;
export const authAvailable = databaseAvailable && Boolean(process.env.PTC_AUTH_SECRET?.length >= 32);
export const googleAvailable = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
export const turnstileAvailable = Boolean(process.env.TURNSTILE_SITE_KEY && process.env.TURNSTILE_SECRET_KEY);
let auth;

export function getAuth() {
  if (!auth) {
    if (!authAvailable) throw new Error("Authentication not configured");
    auth = betterAuth({
      appName: "Patrick Tech",
      baseURL: appOrigin,
      basePath: "/api/auth",
      trustedOrigins: [appOrigin],
      secret: process.env.PTC_AUTH_SECRET,
      database: db(),
      emailAndPassword: {
        enabled: true,
        minPasswordLength: 12,
        maxPasswordLength: 128,
      },
      socialProviders: googleAvailable ? {
        google: {
          clientId: process.env.GOOGLE_CLIENT_ID,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET,
          prompt: "select_account",
          includeGrantedScopes: false,
        },
      } : {},
      account: {
        accountLinking: {enabled: false},
        encryptOAuthTokens: true,
      },
      advanced: {
        cookiePrefix: "ptc",
        useSecureCookies: appOrigin.startsWith("https:"),
        ipAddress: {ipAddressHeaders: process.env.VERCEL ? ["x-vercel-forwarded-for"] : []},
      },
      rateLimit: {enabled: true, storage: "database"},
    });
  }
  return auth;
}
