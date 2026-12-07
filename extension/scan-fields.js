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
  const resumeLabel = "Résumé upload";
  const controlSelector = "input, select, [role='combobox'], [contenteditable='true'][role='textbox']";
  const surveyCategories = [
    { label: "Veteran status", names: /\b(veterans?|veteranstatus|military (status|service))\b/ },
    { label: "Disability status", names: /\b(disabilit(?:y|ies)|disabilitystatus|disabled|handicap(?:ped)?)\b/ },
    { label: "Race or ethnicity", names: /\b(race|ethnicity|raceethnicity|racial identity|ethnic origin)\b/ },
    { label: "Gender", names: /\b(gender|genderidentity|sex at birth)\b/ },
  ];
  const surveyGroups = new Map();
  let hasExternalFrame = false;

  function normalize(value) {
    return value.normalize("NFD").replace(/\p{M}/gu, "")
      .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  }

  function matchText(values) {
    const text = values.filter(Boolean).map(normalize);
    const matches = categories.filter(({ names }) => text.some((value) => names.test(value)));
    return matches.length === 1 ? matches[0] : undefined;
  }

  function nearbyLabels(field, captionSelector = "span, p, div, label:not([for]), strong") {
    const labels = [];
    let node = field;
    // Some forms put the caption next to an input wrapper instead of the input.
    for (let depth = 0; node && depth < 3; depth++, node = node.parentElement) {
      if (depth && node.querySelectorAll(controlSelector).length !== 1) break;
      const sibling = node.previousElementSibling;
      if (!sibling?.matches(captionSelector) ||
          sibling.matches(controlSelector) || sibling.querySelector(controlSelector)) continue;
      const caption = sibling.textContent.trim();
      if (caption.length <= 80) labels.push(caption);
    }
    return labels;
  }

  function accessibleLabels(field, root) {
    const linkedLabels = (field.getAttribute("aria-labelledby") ?? "").split(/\s+/)
      .map((id) => root.getElementById(id)?.textContent);
    const labels = Array.from(field.labels ?? [], (label) => {
      const copy = label.cloneNode(true);
      for (const control of copy.querySelectorAll(controlSelector)) control.remove();
      return copy.textContent;
    });
    return [...linkedLabels, field.getAttribute("aria-label"), ...labels];
  }

  function scanResumeInput(field, root) {
    // Upload widgets can hide the native file input and expose their own picker.
    if (field.matches(":disabled, [aria-disabled='true']") || field.closest("[inert]")) return;

    const directHints = [
      ...accessibleLabels(field, root), field.name, field.id, field.title,
      field.getAttribute("data-automation-id"), field.getAttribute("data-testid"), ...field.classList,
    ].filter(Boolean).map(normalize);
    const isOtherAttachment = (text) => /\b(cover ?letter|transcript|portfolio)\b/.test(text);
    const isResume = (text) => /\b(resume|cv|curriculum ?vitae)(upload|file|attachment)?\b/.test(text);
    if (directHints.some(isOtherAttachment)) return;

    const nearbyHints = nearbyLabels(field, "span, p, div, label:not([for]), strong, button, [role='button']")
      .map(normalize);
    if (directHints.some(isResume) ||
        (nearbyHints.some(isResume) && !nearbyHints.some(isOtherAttachment))) {
      counts.set(resumeLabel, (counts.get(resumeLabel) ?? 0) + 1);
    }
  }

  function scanRoot(root) {
    for (const element of root.querySelectorAll("*")) {
      if (element.tagName === "IFRAME" && element.getClientRects().length) {
        if (element.contentDocument) scanRoot(element.contentDocument);
        else hasExternalFrame = true;
      }
      if (element.shadowRoot) scanRoot(element.shadowRoot);
      if (element.matches(controlSelector + ", [role='radio'], [role='checkbox']")) scanField(element, root);
    }
  }

  function scanSurveyQuestion(field, root, isChoice) {
    const group = isChoice ? field.closest("[role='radiogroup'], [role='group'], fieldset") : null;
    const hints = [
      ...accessibleLabels(field, root),
      field.name, field.id, field.getAttribute("data-automation-id"), field.getAttribute("data-testid"),
    ];
    if (group) {
      hints.push(...accessibleLabels(group, root), group.querySelector(":scope > legend")?.textContent);
    }
    const text = hints.filter(Boolean).map(normalize);
    let categories = surveyCategories.filter(({ names }) => text.some((value) => names.test(value)));
    if (!categories.length && !isChoice) {
      const captions = nearbyLabels(field).map(normalize);
      categories = surveyCategories.filter(({ names }) => captions.some((value) => names.test(value)));
    }
    if (categories.length !== 1) return false;

    const { label } = categories[0];
    const owner = group ?? field.form ?? root;
    if (!surveyGroups.has(owner)) surveyGroups.set(owner, new Map());
    const questions = surveyGroups.get(owner);
    const key = isChoice ? (field.name || group || field) : field;
    if (questions.has(key)) return true;

    questions.set(key, label);
    counts.set(label, (counts.get(label) ?? 0) + 1);
    return true;
  }

  function scanField(field, root) {
    if (field.tagName === "INPUT" && field.type === "file") {
      scanResumeInput(field, root);
      return;
    }
    if (field.matches(":disabled, [readonly], [aria-disabled='true']") ||
        field.closest("[inert], [aria-hidden='true']") ||
        !field.getClientRects().length ||
        field.ownerDocument.defaultView.getComputedStyle(field).visibility !== "visible") return;

    const role = field.getAttribute("role");
    if (role === "combobox" &&
        field.querySelector("input, select, [role='textbox']")) return;

    const isChoice = (field.tagName === "INPUT" && ["radio", "checkbox"].includes(field.type)) ||
      ["radio", "checkbox"].includes(role);
    if (field.tagName === "SELECT" || role === "combobox" || isChoice) {
      if (scanSurveyQuestion(field, root, isChoice) || isChoice) return;
    }
    if (field.tagName === "INPUT" &&
        !["text", "email", "tel", "search", "number"].includes(field.type)) return;

    const hints = (field.getAttribute("autocomplete") ?? "").toLowerCase().split(/\s+/);
    const category = categories.find(({ hint }) => hint && hints.includes(hint)) ??
      (hints.includes("country-name") ? categories.find(({ hint }) => hint === "country") : undefined) ??
      matchText(accessibleLabels(field, root)) ??
      categories.find(({ type }) => type && type === field.type) ??
      matchText([field.getAttribute("placeholder")]) ??
      matchText([field.name, field.id, field.getAttribute("data-automation-id"), field.getAttribute("data-testid")]) ??
      matchText(nearbyLabels(field)) ??
      matchText(Array.from(field.classList));

    if (category) counts.set(category.label, (counts.get(category.label) ?? 0) + 1);
  }

  scanRoot(document);
  const matches = [...categories, ...surveyCategories].filter(({ label }) => counts.has(label))
    .map(({ label }) => ({ label, count: counts.get(label) }));
  if (counts.has(resumeLabel)) matches.push({ label: resumeLabel, count: counts.get(resumeLabel) });
  return { matches, hasExternalFrame };
}
