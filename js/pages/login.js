document.addEventListener("DOMContentLoaded", async function () {
  await GWB.initBase("Account");

  var loginCard = document.getElementById("login-card");
  var signupCard = document.getElementById("signup-card");
  var accountCard = document.getElementById("account-card");
  var params = new URLSearchParams(location.search);
  var redirect = params.get("redirect") || "../voting/";

  function showLogin() {
    loginCard.classList.remove("is-hidden");
    signupCard.classList.add("is-hidden");
    accountCard.classList.add("is-hidden");
  }

  function showSignup() {
    loginCard.classList.add("is-hidden");
    signupCard.classList.remove("is-hidden");
    accountCard.classList.add("is-hidden");
  }

  async function showAccount(session) {
    loginCard.classList.add("is-hidden");
    signupCard.classList.add("is-hidden");
    accountCard.classList.remove("is-hidden");
    var profile = await GWB.getUserProfile(session.user.id);
    var name = profile && profile.display_name ? profile.display_name : GWB.getAuthorName(session.user);
    document.getElementById("account-greeting").textContent = "Signed in as " + name;
    document.getElementById("account-display-name").value = name;
    document.getElementById("account-tip-points").textContent = profile ? profile.tip_points || 0 : 0;
  }

  var session = await GWB.getSession();
  if (session) {
    await GWB.ensureUserProfile(session.user);
    showAccount(session);
  } else showLogin();

  document.getElementById("show-signup").addEventListener("click", showSignup);
  document.getElementById("show-login").addEventListener("click", showLogin);

  document.getElementById("login-form").addEventListener("submit", async function (e) {
    e.preventDefault();
    var errEl = document.getElementById("login-error");
    errEl.textContent = "";
    try {
      var res = await GWB.signIn(
        document.getElementById("login-email").value.trim(),
        document.getElementById("login-password").value
      );
      if (res.error) throw res.error;
      location.href = redirect;
    } catch (err) {
      errEl.textContent = err.message || "Login failed";
    }
  });

  document.getElementById("signup-form").addEventListener("submit", async function (e) {
    e.preventDefault();
    var errEl = document.getElementById("signup-error");
    errEl.textContent = "";
    try {
      var res = await GWB.signUp(
        document.getElementById("signup-email").value.trim(),
        document.getElementById("signup-password").value,
        document.getElementById("signup-name").value.trim()
      );
      if (res.error) throw res.error;
      if (res.data.session) {
        location.href = redirect;
      } else {
        errEl.textContent = "Account created — check your email to confirm, then sign in.";
        showLogin();
      }
    } catch (err) {
      errEl.textContent = err.message || "Sign up failed";
    }
  });

  document.getElementById("save-profile-btn").addEventListener("click", async function () {
    var session = await GWB.getSession();
    if (!session) return;
    var name = document.getElementById("account-display-name").value.trim();
    if (!name) return;
    await GWB.updateUserProfile(session.user.id, { display_name: name });
    document.getElementById("account-greeting").textContent = "Signed in as " + name;
    GWB.buildShellAuthLink();
  });

  document.getElementById("logout-btn").addEventListener("click", async function () {
    await GWB.signOut();
    showLogin();
    GWB.buildShellAuthLink();
  });
});
