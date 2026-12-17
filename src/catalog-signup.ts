// The newsletter service owns double opt-in, list membership and delivery.
// Request its public challenge only when a player chooses to subscribe.
interface Turnstile {
  render(container: HTMLElement, options: {
    sitekey: string;
    theme: string;
    size: string;
    callback: (token: string) => void;
    "expired-callback": () => void;
    "error-callback": () => void;
  }): string;
  remove(id: string): void;
}

let loader: Promise<Turnstile> | undefined;
function loadChallenge() {
  return loader ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    const fail = () => {
      clearTimeout(timer);
      script.remove();
      loader = undefined;
      reject(new Error("Verification unavailable"));
    };
    const timer = window.setTimeout(fail, 15000);
    script.onerror = fail;
    script.onload = () => {
      const api = (window as Window & { turnstile?: Turnstile }).turnstile;
      // This script loads asynchronously. Turnstile's ready() is only for synchronous scripts.
      if (!api?.render) return fail();
      clearTimeout(timer);
      resolve(api);
    };
    document.head.append(script);
  });
}

export function mountSignup() {
  const open = document.querySelector<HTMLButtonElement>("#email-updates")!;
  const dialog = document.querySelector<HTMLDialogElement>("#signup")!;
  const title = dialog.querySelector("h2")!;
  const description = dialog.querySelector<HTMLElement>("#signup-description")!;
  const form = dialog.querySelector("form")!;
  const submit = form.querySelector("button")!;
  const verification = dialog.querySelector<HTMLElement>("#signup-verification")!;
  const status = dialog.querySelector<HTMLElement>("#signup-status")!;
  const fallback = dialog.querySelector<HTMLAnchorElement>("#signup-fallback")!;
  const done = dialog.querySelector<HTMLButtonElement>(".done")!;
  let widget: { api: Turnstile; id: string } | undefined;
  let request: AbortController | undefined;
  let attempt = 0;

  function clearChallenge() {
    attempt++;
    submit.disabled = true;
    widget?.api.remove(widget.id);
    widget = undefined;
    verification.replaceChildren();
  }

  function problem(message: string) {
    status.textContent = message;
    fallback.hidden = false;
  }

  async function verify() {
    clearChallenge();
    verification.textContent = "Loading verification…";
    const current = attempt;
    let failed = false;
    const unavailable = () => {
      if (current !== attempt) return;
      submit.disabled = true;
      if (!widget) verification.replaceChildren();
      failed = true;
      problem("Verification couldn’t load. Try again or use the signup page.");
    };
    try {
      const api = await loadChallenge();
      if (current !== attempt) return;
      verification.replaceChildren();
      const id = api.render(verification, {
        sitekey: "0x4AAAAAADk4Vi9kg773i1pu",
        theme: "dark",
        size: verification.clientWidth >= 300 ? "flexible" : "compact",
        callback: () => {
          if (current !== attempt || request) return;
          submit.disabled = false;
          if (failed) {
            failed = false;
            status.textContent = "";
            fallback.hidden = true;
          }
        },
        "expired-callback": () => { if (current === attempt) submit.disabled = true; },
        "error-callback": unavailable,
      });
      widget = { api, id };
    } catch {
      unavailable();
    }
  }

  open.hidden = false;
  open.addEventListener("click", () => {
    dialog.showModal();
    void verify();
  });
  dialog.querySelector(".dismiss")!.addEventListener("click", () => dialog.close());
  done.addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    request?.abort();
    request = undefined;
    clearChallenge();
    form.reset();
    submit.textContent = "Subscribe";
    form.hidden = false;
    description.hidden = false;
    title.textContent = "Game updates by email";
    fallback.hidden = true;
    done.hidden = true;
    status.textContent = "";
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (submit.disabled || request) return;
    submit.disabled = true;
    fallback.hidden = true;
    submit.textContent = "Subscribing…";
    status.textContent = "";
    const controller = new AbortController();
    request = controller;
    const timeout = window.setTimeout(() => controller.abort(), 30000);
    try {
      const body = new URLSearchParams();
      for (const [key, value] of new FormData(form)) body.set(key, String(value));
      const response = await fetch(form.action, { method: "POST", body, signal: controller.signal });
      const result = await response.json();
      if (controller !== request) return;
      if (response.ok && result.ok === true) {
        clearChallenge();
        form.reset();
        form.hidden = true;
        description.hidden = true;
        title.textContent = "Check your inbox";
        status.textContent = "Click the link in the confirmation email to join the Games list. If you’re already subscribed, you’re all set.";
        done.hidden = false;
        done.focus();
      } else {
        status.textContent = result.message || "Couldn’t subscribe. Please try again.";
      }
    } catch {
      if (controller === request) problem("Couldn’t reach the newsletter service. Please try again.");
    } finally {
      clearTimeout(timeout);
      if (controller === request) {
        request = undefined;
        submit.textContent = "Subscribe";
        if (!form.hidden) void verify();
      }
    }
  });
}
