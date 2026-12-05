// Chrome serializes this function when it runs in the active tab.
function scanProfileFields() {
  const categories = [
    { label: "First name", hint: "given-name", names: /\b(first ?name|given ?name|forename|fname)\b/ },
    { label: "Last name", hint: "family-name", names: /\b(last ?name|family ?name|surname|lname)\b/ },
    { label: "Full name", hint: "name", names: /^(name|full ?name|legal ?name|candidate ?name|applicant ?name)$/ },
    { label: "Email address", hint: "email", names: /\b(e ?mail( ?address)?)\b/, type: "email" },
    { label: "Phone number", hint: "tel", names: /\b(phone( ?number)?|telephone|mobile( ?number)?|cell phone)\b/, type: "tel" },
    { label: "City", hint: "address-level2", names: /\b(city|town|locality|municipality)\b/ },
    { label: "State or province", hint: "address-level1", names: /\b(state|province|region)\b/ },
    { label: "Country", hint: "country", names: /\b(country( ?name)?)\b/ },
    { label: "Location", names: /^(current location|location|where are you based)$/ },
  ];
  const counts = new Map();
  const controlSelector = "input, select, [role='combobox'], [contenteditable='true'][role='textbox']";
  let hasExternalFrame = false;

  function matchText(values) {
    const text = values.filter(Boolean).map((value) => value
      .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ").trim());
    const matches = categories.filter(({ names }) => text.some((value) => names.test(value)));
    return matches.length === 1 ? matches[0] : undefined;
  }

  function nearbyLabels(field) {
    const labels = [];
    let node = field;
    // Some forms put the caption next to an input wrapper instead of the input.
    for (let depth = 0; node && depth < 3; depth++, node = node.parentElement) {
      if (depth && node.querySelectorAll(controlSelector).length !== 1) break;
      const sibling = node.previousElementSibling;
      if (!sibling?.matches("span, p, div, label:not([for]), strong") ||
          sibling.matches(controlSelector) || sibling.querySelector(controlSelector)) continue;
      const caption = sibling.textContent.trim();
      if (caption.length <= 80) labels.push(caption);
    }
    return labels;
  }

  function scanRoot(root) {
    for (const element of root.querySelectorAll("*")) {
      if (element.tagName === "IFRAME" && element.getClientRects().length) {
        if (element.contentDocument) scanRoot(element.contentDocument);
        else hasExternalFrame = true;
      }
      if (element.shadowRoot) scanRoot(element.shadowRoot);
      if (element.matches(controlSelector)) scanField(element, root);
    }
  }

  function scanField(field, root) {
    if (field.matches(":disabled, [readonly], [aria-disabled='true']") ||
        field.closest("[inert], [aria-hidden='true']") ||
        !field.getClientRects().length ||
        field.ownerDocument.defaultView.getComputedStyle(field).visibility !== "visible") return;

    if (field.tagName === "INPUT" &&
        !["text", "email", "tel", "search", "number"].includes(field.type)) return;
    if (field.getAttribute("role") === "combobox" &&
        field.querySelector("input, select, [role='textbox']")) return;

    const hints = (field.getAttribute("autocomplete") ?? "").toLowerCase().split(/\s+/);
    const linkedLabels = (field.getAttribute("aria-labelledby") ?? "").split(/\s+/)
      .map((id) => root.getElementById(id)?.textContent);
    const labels = Array.from(field.labels ?? [], (label) => {
      const copy = label.cloneNode(true);
      for (const control of copy.querySelectorAll(controlSelector)) control.remove();
      return copy.textContent;
    });

    const category = categories.find(({ hint }) => hint && hints.includes(hint)) ??
      (hints.includes("country-name") ? categories.find(({ hint }) => hint === "country") : undefined) ??
      matchText([...linkedLabels, field.getAttribute("aria-label"), ...labels]) ??
      categories.find(({ type }) => type && type === field.type) ??
      matchText([field.getAttribute("placeholder")]) ??
      matchText([field.name, field.id, field.getAttribute("data-automation-id"), field.getAttribute("data-testid")]) ??
      matchText(nearbyLabels(field)) ??
      matchText(Array.from(field.classList));

    if (category) counts.set(category.label, (counts.get(category.label) ?? 0) + 1);
  }

  scanRoot(document);
  const matches = categories.filter(({ label }) => counts.has(label))
    .map(({ label }) => ({ label, count: counts.get(label) }));
  return { matches, hasExternalFrame };
}
