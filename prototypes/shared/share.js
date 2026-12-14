export function formatWhatsAppResult({ title, seed, scores, url }) {
  let shareUrl = String(url);
  const seededUrl = new URL(shareUrl);
  if (seededUrl.searchParams.get("seed") !== seed) {
    seededUrl.searchParams.set("seed", seed);
    shareUrl = seededUrl.href;
  }
  return [title, `Seed: ${seed}`, ...scores, shareUrl].join("\n");
}

export async function copyWhatsAppResult(result, { status, fallback, signal }) {
  if (signal?.aborted) return false;
  status.hidden = false;
  try {
    await navigator.clipboard.writeText(result);
  } catch {
    if (signal?.aborted) return false;
    status.textContent = "Copy the selected result to share on WhatsApp.";
    fallback.value = result;
    fallback.readOnly = true;
    fallback.hidden = false;
    fallback.focus();
    fallback.setSelectionRange(0, result.length);
    return false;
  }

  if (signal?.aborted) return false;
  fallback.hidden = true;
  status.textContent = "Result copied for WhatsApp.";
  return true;
}
