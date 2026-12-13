export function formatWhatsAppResult({ title, seed, scores, url }) {
  const seededUrl = new URL(url);
  if (seededUrl.searchParams.get("seed") !== seed) {
    seededUrl.searchParams.set("seed", seed);
  }
  return [title, `Seed: ${seed}`, ...scores, seededUrl.href].join("\n");
}

export async function copyWhatsAppResult(result, { status, fallback }) {
  status.hidden = false;
  try {
    await navigator.clipboard.writeText(result);
  } catch {
    status.textContent = "Copy the selected result to share on WhatsApp.";
    fallback.value = result;
    fallback.readOnly = true;
    fallback.hidden = false;
    fallback.focus();
    fallback.setSelectionRange(0, result.length);
    return false;
  }

  fallback.hidden = true;
  status.textContent = "Result copied for WhatsApp.";
  return true;
}
