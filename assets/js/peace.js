// The Peace Commissioner request form. Sends to the same CRM address as the
// contact form (config.js), as a "Peace Commissioner Query", which the CRM files
// under its Peace Commissioner category. The CRM keeps one free-text field, so
// what's needed, the deadline and when and where suits all go into the message
// text, with a short first line that becomes the case's title.
(function () {
  "use strict";

  var CONFIG = window.SITE_CONFIG || {};
  var form = document.getElementById("pc-form");
  if (!form) return;

  // Both must be values the CRM already knows (see contact.js), or it files the
  // request as "Other Query" / "Request for help".
  var CATEGORY = "Peace Commissioner Query";
  var NATURE = "Request for help";
  var MAX_MESSAGE = 3000; // the CRM's limit for the message text

  // Same list as the contact form (assets/js/contact.js).
  var AREAS = [
    "Kildare Town", "Newbridge", "Kilcullen", "Rathangan", "Monasterevin", "Suncroft", "Brownstown",
    "The Curragh", "Cherryville", "Nurney", "Kildangan", "Lackagh", "Ellistown", "Milltown", "Athgarvan", "Allen", "Straffan",
    "Kilmeage", "Two Mile House", "Ballysax", "Naas", "Athy", "Clane", "Sallins", "Prosperous",
    "Maynooth", "Celbridge", "Leixlip", "Kilcock", "Castledermot", "Kill", "Johnstown", "Robertstown",
    "Carbury", "Ballymore Eustace", "Outside Co. Kildare",
  ];
  var WHERE = {
    office: "Noel's office, 4 Market Square, Kildare",
    visit: "can't easily travel, please call to them",
    any: "anywhere that suits Noel",
  };

  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  var startedAt = Date.now();

  var list = $("#area-list");
  AREAS.forEach(function (a) { var o = document.createElement("option"); o.value = a; list.appendChild(o); });

  // Dates: nothing before today.
  var today = new Date();
  function iso(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  form.elements.needed_by.min = iso(today);
  function niceDate(v) {
    var p = v.split("-").map(Number);
    var d = new Date(p[0], p[1] - 1, p[2]);
    return d.toLocaleDateString("en-IE", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  }

  // ----- Checking ---------------------------------------------------------
  function phoneOk(p) { var d = p.replace(/[^\d]/g, ""); return d.length >= 7 && d.length <= 15 && /^[+\d\s().-]+$/.test(p); }

  function setErr(name, msg) {
    var field = form.querySelector('[data-field="' + name + '"]') || (form.elements[name] && form.elements[name].closest && form.elements[name].closest(".field"));
    if (!field) return;
    field.classList.toggle("invalid", !!msg);
    var e = $(".err", field);
    if (e) e.textContent = msg || "";
  }

  function checked(name) { return $all('input[name="' + name + '"]:checked', form).map(function (c) { return c.value; }); }

  function values() {
    return {
      tasks: checked("tasks"),
      purpose: form.elements.purpose.value.trim(),
      how_many: form.elements.how_many.value,
      needed_by: form.elements.needed_by.value,
      area: form.elements.area.value.trim(),
      where: (form.querySelector('input[name="where"]:checked') || {}).value || "office",
      when: checked("when"),
      notes: form.elements.notes.value.trim(),
      first_name: form.elements.first_name.value.trim(),
      last_name: form.elements.last_name.value.trim(),
      email: form.elements.email.value.trim(),
      phone: form.elements.phone.value.trim(),
      contact_method: (form.querySelector('input[name="contact_method"]:checked') || {}).value || "",
      consent: form.elements.consent.checked ? "Yes" : "No",
    };
  }

  function validate() {
    var v = values(), errors = {};
    if (!v.tasks.length) errors.tasks = "Please tick what you need, or \"Not sure what's needed\".";
    if (v.purpose.length < 2) errors.purpose = "Please say what the document is for, such as a passport or SUSI form.";
    if (v.needed_by && v.needed_by < iso(today)) errors.needed_by = "That date has passed. Leave it empty if there's no deadline.";
    if (!v.area) errors.area = "Please enter your area.";
    if (!v.first_name) errors.first_name = "Please enter your first name.";
    if (!v.last_name) errors.last_name = "Please enter your last name.";
    if (v.email && !EMAIL_RE.test(v.email)) errors.email = "That email address doesn't look right.";
    if (v.phone && !phoneOk(v.phone)) errors.phone = "That phone number doesn't look right.";
    if (!v.email && !v.phone) errors.email = "Please give an email address or phone number, so we can arrange a time.";
    if (!v.contact_method) errors.contact_method = "Please choose how you'd like us to contact you.";
    if (v.contact_method === "Email" && !v.email) errors.email = "Please add your email address, as you'd like a reply by email.";
    if ((v.contact_method === "Phone call" || v.contact_method === "Text message") && !v.phone) errors.phone = "Please add your phone number, as you'd like us to phone or text.";
    if (v.consent !== "Yes") errors.consent = "Please confirm we can use your details to arrange this.";
    ["tasks", "purpose", "needed_by", "area", "first_name", "last_name", "email", "phone", "contact_method", "consent"].forEach(function (k) { setErr(k, errors[k]); });
    return { ok: !Object.keys(errors).length, values: v };
  }

  form.addEventListener("input", function (e) { if (e.target.name) setErr(e.target.name, ""); });
  form.addEventListener("change", function (e) { if (e.target.name) setErr(e.target.name, ""); });
  var notes = form.elements.notes;
  notes.addEventListener("input", function () { $("#notes-count").textContent = notes.value.length + " / 1000"; });

  // ----- The message the office receives ----------------------------------
  // The CRM's case title is the request type plus this first line (cut at about
  // 80 characters), so the first line is short: what it's for and any deadline.
  function message(v) {
    var by = v.needed_by ? ", by " + niceDate(v.needed_by) : "";
    var purpose = v.purpose;
    var room = 80 - "Peace Commissioner: ".length - by.length;
    if (purpose.length > room) purpose = purpose.slice(0, room - 1).replace(/[\s,]+\S*$/, "") + "…";
    var first = "Peace Commissioner: " + purpose + by;
    var lines = [first];
    lines.push("Needs: " + v.tasks.join("; "));
    lines.push("For: " + v.purpose);
    lines.push("Documents: " + (v.how_many || "not sure"));
    lines.push("Needed by: " + (v.needed_by ? niceDate(v.needed_by) : "no deadline given"));
    lines.push("Where: " + WHERE[v.where]);
    lines.push("When suits: " + (v.when.length ? v.when.join(", ") : "not given"));
    if (v.notes) lines.push("", "Notes:", v.notes);
    return lines.join("\n").slice(0, MAX_MESSAGE);
  }

  function renderReview(v) {
    var rows = [
      ["Area", v.area],
      ["Request", message(v)],
      ["Name", v.first_name + " " + v.last_name],
      ["Email", v.email || "Not given"],
      ["Phone", v.phone || "Not given"],
      ["Contact me by", v.contact_method],
    ];
    var dl = $("#review-list");
    dl.innerHTML = "";
    rows.forEach(function (r) {
      var dt = document.createElement("dt"); dt.textContent = r[0];
      var dd = document.createElement("dd"); dd.textContent = r[1];
      dl.appendChild(dt); dl.appendChild(dd);
    });
  }

  function goTo(step) {
    $all(".form-step", form).forEach(function (s) { s.hidden = Number(s.getAttribute("data-step")) !== step; });
    $("#form").scrollIntoView({ behavior: "smooth", block: "start" });
    var h = $('.form-step[data-step="' + step + '"] h2');
    if (h) { h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true }); }
  }

  $("#to-review").addEventListener("click", function () {
    var r = validate();
    if (!r.ok) {
      var first = form.querySelector(".field.invalid input, .field.invalid textarea, .field.invalid select");
      if (first) first.focus();
      return;
    }
    renderReview(r.values);
    goTo(2);
  });
  $("#back").addEventListener("click", function () { goTo(1); });

  // ----- Sending ----------------------------------------------------------
  var endpoint = CONFIG.FORM_ENDPOINT || "";
  var previewMode = !/^https:\/\//.test(endpoint);

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var r = validate();
    if (!r.ok) { goTo(1); return; }
    var v = r.values;
    var btn = $("#send"), errBox = $("#send-error");
    errBox.hidden = true;
    btn.disabled = true;
    btn.textContent = "Sending…";

    var text = message(v);
    if (previewMode) {
      setTimeout(function () { done("WEB-PREVIEW", v, text, true); }, 400);
      return;
    }

    var payload = new URLSearchParams();
    payload.append("category", CATEGORY);
    payload.append("nature", NATURE);
    payload.append("area", v.area);
    payload.append("first_name", v.first_name);
    payload.append("last_name", v.last_name);
    payload.append("email", v.email);
    payload.append("phone", v.phone);
    payload.append("contact_method", v.contact_method);
    payload.append("updates", "yes");
    payload.append("consent", v.consent);
    payload.append("description", text);
    payload.append("search_text", "Peace Commissioner form");
    payload.append("website", form.elements.website.value); // spam trap
    payload.append("elapsed_ms", String(Date.now() - startedAt));
    payload.append("page", location.href);

    // The CRM answers {ok: true, ref} or {ok: false, error}; its error text is
    // written for the person.
    fetch(endpoint, { method: "POST", body: payload })
      .then(function (res) { return res.json().catch(function () { return null; }); })
      .then(function (data) {
        if (data && data.ok && data.ref) { done(data.ref, v, text, false); return; }
        failed(data && data.error);
      })
      .catch(function () { failed(null); });

    function failed(msg) {
      btn.disabled = false;
      btn.textContent = "Send request";
      errBox.textContent = (msg || "Sorry, your request couldn't be sent. Please check your connection and try again.") +
        " Nothing has been sent yet. You can also email " + CONFIG.FALLBACK_EMAIL + " or phone " + CONFIG.OFFICE_PHONE + ".";
      errBox.hidden = false;
    }
  });

  function done(ref, v, text, preview) {
    $all(".form-step", form).forEach(function (s) { s.hidden = true; });
    var box = $("#success");
    box.hidden = false;
    $("#success-ref").textContent = ref;
    var reach = { "Email": "by email at " + v.email, "Phone call": "by phone on " + v.phone, "Text message": "by text on " + v.phone };
    $("#success-line").textContent = "We'll be in touch " + (reach[v.contact_method] || "soon") + " to arrange a time. Please quote your reference if you contact us about it.";
    if (preview) {
      $("#success-line").textContent = "Preview mode: nothing was sent. Below is what the office would receive.";
      $("#preview-mail").hidden = false;
      $("#preview-body").textContent = text;
    }
    box.scrollIntoView({ behavior: "smooth", block: "start" });
  }
})();
