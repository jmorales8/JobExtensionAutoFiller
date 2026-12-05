// Chrome serializes this function when it runs in the active tab.
function scanProfileFields() {
  const categories = [
    { label: "First name", hint: "given-name", names: /\b(first ?name|given ?name|forename|fname)\b/ },
    { label: "Last name", hint: "family-name", names: /\b(last ?name|family ?name|surname|lname)\b/ },
    { label: "Email address", hint: "email", names: /\b(e ?mail( ?address)?)\b/, type: "email" },
    { label: "Phone number", hint: "tel", names: /\b(phone( ?number)?|telephone|mobile( ?number)?|cell phone)\b/, type: "tel" },
    { label: "City", hint: "address-level2", names: /\b(city|town|locality|municipality)\b/ },
    { label: "State or province", hint: "address-level1", names: /\b(state|province|region)\b/ },
    { label: "Country", hint: "country", names: /\b(country( ?name)?)\b/ },
  ];
  const counts = new Map();

  function matchText(values) {
    const text = values.filter(Boolean).map((value) => value
      .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " "))
      .join(" ");
    const matches = categories.filter(({ names }) => names.test(text));
    return matches.length === 1 ? matches[0] : undefined;
  }

  for (const field of document.querySelectorAll("input, select")) {
    if (field.matches(":disabled, [readonly], [aria-disabled='true']") ||
        field.closest("[inert], [aria-hidden='true']") ||
        !field.getClientRects().length ||
        getComputedStyle(field).visibility !== "visible") continue;

    if (field.tagName === "INPUT" &&
        !["text", "email", "tel", "search"].includes(field.type)) continue;

    const hints = (field.getAttribute("autocomplete") ?? "").toLowerCase().split(/\s+/);
    const linkedLabels = (field.getAttribute("aria-labelledby") ?? "").split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent);
    const labels = Array.from(field.labels ?? [], (label) => label.textContent);
    const adjacentText = field.previousElementSibling;
    const nearbyLabel = adjacentText?.matches("span, p, div, label:not([for])") &&
      !adjacentText.querySelector("input, select, textarea, button") &&
      adjacentText.textContent.trim().length <= 80
      ? adjacentText.textContent
      : undefined;

    const category = categories.find(({ hint }) => hints.includes(hint)) ??
      (hints.includes("country-name") ? categories.find(({ hint }) => hint === "country") : undefined) ??
      matchText([...linkedLabels, field.getAttribute("aria-label"), ...labels]) ??
      categories.find(({ type }) => type && type === field.type) ??
      matchText([field.getAttribute("placeholder")]) ??
      matchText([field.name, field.id]) ??
      matchText([nearbyLabel]) ??
      matchText([field.getAttribute("class")]);

    if (category) counts.set(category.label, (counts.get(category.label) ?? 0) + 1);
  }

  return categories.filter(({ label }) => counts.has(label))
    .map(({ label }) => ({ label, count: counts.get(label) }));
}
