// The sign-up form. Kept out of the page so the site can forbid inline scripts.
if (matchMedia("(prefers-reduced-motion: reduce)").matches) document.documentElement.classList.add("reduced");

// Where people came from, e.g. ?src=event on the QR code.
const src = new URLSearchParams(location.search).get("src");
if (src) document.getElementById("source").value = src.replace(/[^\w-]/g, "").slice(0, 40);

const form = document.getElementById("interest-form");
const err = document.getElementById("form-error");
const btn = document.getElementById("submit");

function el(tag, attrs, text) {
  const e = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([k, v]) => e.setAttribute(k, v));
  if (text) e.textContent = text;
  return e;
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  err.hidden = true;
  const name = form.name.value.trim(), email = form.email.value.trim();
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    err.textContent = !name ? "Add your name so we know who you are." : "Check your email address: it doesn’t look complete.";
    err.hidden = false;
    (!name ? form.name : form.email).focus();
    return;
  }
  btn.disabled = true;
  btn.textContent = "Registering…";
  try {
    const res = await fetch("/api/interest", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(new FormData(form)).toString() });
    if (res.status === 429) throw new Error("busy");
    if (!res.ok) throw new Error(String(res.status));
    // Built with textContent, so nothing typed into the form can run as code.
    const done = el("div", { class: "done", role: "status", tabindex: "-1", id: "done" });
    done.append(el("img", { src: "logo.svg", alt: "" }), el("h3", {}, "You’re on the list."),
      el("p", {}, `Thanks, ${name.split(" ")[0]}. We’ll email ${email} when your place is ready.`));
    document.getElementById("form-box").replaceChildren(done);
    done.focus();
  } catch (e) {
    err.textContent = e.message === "busy"
      ? "Lots of people are registering right now. Wait a minute, then press Register again."
      : "That didn’t go through. Check your connection and press Register again.";
    err.hidden = false;
    btn.disabled = false;
    btn.textContent = "Register my interest";
  }
});
