const passport = require("passport");
const GoogleStrategy = require("passport-google-oauth20").Strategy;

const PORT = process.env.PORT || 3000;

/** Configuração do login com Google lida do ambiente. */
const googleConfig = {
  clientId: process.env.GOOGLE_CLIENT_ID || "",
  clientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
  callbackUrl: process.env.GOOGLE_CALLBACK_URL || `http://localhost:${PORT}/auth/google/callback`,
};
googleConfig.configurado = Boolean(googleConfig.clientId && googleConfig.clientSecret);

let configurado = false;

/** Registra a estratégia do Google no passport (uma única vez por processo). */
function configurarPassport() {
  if (configurado) return passport;
  configurado = true;
  passport.serializeUser((user, done) => done(null, user));
  passport.deserializeUser((user, done) => done(null, user));
  if (googleConfig.configurado) {
    passport.use(new GoogleStrategy(
      { clientID: googleConfig.clientId, clientSecret: googleConfig.clientSecret, callbackURL: googleConfig.callbackUrl },
      (_at, _rt, profile, done) => {
        const email = Array.isArray(profile.emails) && profile.emails[0] ? profile.emails[0].value : "";
        done(null, { id: profile.id, name: profile.displayName || "Usuario Google", email, emailVerified: profile.emails?.[0]?.verified === true, provider: "google" });
      },
    ));
  }
  return passport;
}

module.exports = { googleConfig, configurarPassport };
