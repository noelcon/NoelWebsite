// The "Report a derelict home" form. Sends to the same CRM address as the
// contact form (config.js). The CRM takes text fields only, so the location
// (Eircode, address and map pin) goes into the message text, where the office
// sees all of it. Photos can't be sent through the CRM yet: after sending, the
// person is offered an email to the office with the reference filled in.
(function () {
  "use strict";

  var CONFIG = window.SITE_CONFIG || {};
  var form = document.getElementById("report-form");
  if (!form) return;

  // The CRM's topic and request type for these reports (both must be values the
  // CRM already knows, or it files them as "Other Query").
  var CATEGORY = "Housing Query";
  var NATURE = "Report a problem";
  var MAX_MESSAGE = 3000; // the CRM's limit for the message text

  // Kildare Town, where the map opens if there's no pin yet.
  var START = { lat: 53.1589, lng: -6.9096, zoom: 14 };
  var TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

  // Same list as the contact form (assets/js/contact.js).
  var AREAS = [
    "Kildare Town", "Newbridge", "Kilcullen", "Rathangan", "Monasterevin", "Suncroft", "Brownstown",
    "The Curragh", "Cherryville", "Nurney", "Kildangan", "Lackagh", "Ellistown", "Milltown", "Athgarvan", "Allen", "Straffan",
    "Kilmeage", "Two Mile House", "Ballysax", "Naas", "Athy", "Clane", "Sallins", "Prosperous",
    "Maynooth", "Celbridge", "Leixlip", "Kilcock", "Castledermot", "Kill", "Johnstown", "Robertstown",
    "Carbury", "Ballymore Eustace", "Outside Co. Kildare",
  ];

  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var EIRCODE_RE = /^([AC-FHKNPRTV-Y]\d{2}|D6W)\s?[0-9AC-FHKNPRTV-Y]{4}$/i;

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  var startedAt = Date.now();
  var pin = null; // { lat, lng, source, accuracy }

  var list = $("#area-list");
  AREAS.forEach(function (a) { var o = document.createElement("option"); o.value = a; list.appendChild(o); });

  // ----- Pin --------------------------------------------------------------
  var map = null, marker = null;

  function round(n) { return Math.round(n * 100000) / 100000; }
  function mapLink(p) { return "https://www.openstreetmap.org/?mlat=" + round(p.lat) + "&mlon=" + round(p.lng) + "#map=18/" + round(p.lat) + "/" + round(p.lng); }
  var SOURCES = { map: "chosen on the map", device: "from the phone's location", photo: "from a photo's location" };

  var HINTS = {
    map: "Drag the pin if it isn't quite on the property.",
    device: "Check it's on the property, and drag it if not.",
    photo: "Check it's on the property, and drag it if not.",
  };

  function setPin(lat, lng, source, accuracy) {
    pin = { lat: lat, lng: lng, source: source, accuracy: accuracy || null };
    var text = "Pin " + SOURCES[source];
    if (pin.accuracy) text += " (accurate to about " + Math.round(pin.accuracy) + " m)";
    text += ". " + HINTS[source];
    status(text, false);
    $("#clear-pin").hidden = false;
    setWhereError("");
    // Zoom in to street level when the pin came from a button.
    if (map) placeMarker(source !== "map");
  }

  function status(text, isError) {
    var s = $("#pin-status");
    s.textContent = text;
    s.classList.toggle("is-error", !!isError);
  }

  $("#clear-pin").addEventListener("click", function () {
    pin = null;
    status("No pin yet.", false);
    $("#clear-pin").hidden = true;
    if (marker) { marker.remove(); marker = null; }
  });

  // Where I am now: the browser's own location, nothing from other companies.
  $("#use-location").addEventListener("click", function () {
    if (!navigator.geolocation) { status("Your browser can't share your location. Tap the map instead.", true); return; }
    status("Finding your location…", false);
    navigator.geolocation.getCurrentPosition(function (pos) {
      setPin(pos.coords.latitude, pos.coords.longitude, "device", pos.coords.accuracy);
    }, function (err) {
      status(err && err.code === 1
        ? "Location is turned off for this site. You can allow it in your browser settings, or tap the map instead."
        : "We couldn't find your location. Try again outside, or tap the map instead.", true);
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  });

  // The map shows as soon as the page opens. Leaflet is stored on this site;
  // the map pictures come from OpenStreetMap.
  function startMap() {
    var box = $("#map");
    loadLeaflet(function (ok) {
      if (!ok) { mapFailed(); return; }
      var L = window.L;
      map = L.map(box, { scrollWheelZoom: false, zoomControl: true }).setView(pin ? [pin.lat, pin.lng] : [START.lat, START.lng], pin ? 17 : START.zoom);
      var tiles = L.tileLayer(TILES, { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors' }).addTo(map);
      var loaded = 0, failed = 0;
      tiles.on("tileload", function () { loaded++; $("#map-fallback").hidden = true; });
      tiles.on("tileerror", function () { failed++; if (!loaded && failed >= 4) mapFailed(); });
      map.on("click", function (e) { setPin(e.latlng.lat, e.latlng.lng, "map"); });
      if (pin) placeMarker(false);
    });
  }
  function mapFailed() { $("#map-fallback").hidden = false; }

  function placeMarker(zoomIn) {
    var L = window.L;
    if (!pin) return;
    if (!marker) {
      marker = L.marker([pin.lat, pin.lng], { draggable: true, autoPan: true, keyboard: true, title: "The property", alt: "Pin for the property" }).addTo(map);
      marker.on("dragend", function () { var p = marker.getLatLng(); setPin(p.lat, p.lng, "map"); });
    } else {
      marker.setLatLng([pin.lat, pin.lng]);
    }
    if (zoomIn) map.setView([pin.lat, pin.lng], Math.max(map.getZoom(), 17));
  }

  var leafletState = null, leafletWaiting = [];
  function loadLeaflet(cb) {
    if (leafletState === "ok") return cb(true);
    leafletWaiting.push(cb);
    if (leafletState === "loading") return;
    leafletState = "loading";
    var css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "assets/vendor/leaflet/leaflet.css";
    document.head.appendChild(css);
    var s = document.createElement("script");
    s.src = "assets/vendor/leaflet/leaflet.js";
    s.onload = function () {
      window.L.Icon.Default.imagePath = "assets/vendor/leaflet/images/";
      leafletState = "ok";
      leafletWaiting.splice(0).forEach(function (f) { f(true); });
    };
    s.onerror = function () { leafletState = null; leafletWaiting.splice(0).forEach(function (f) { f(false); }); };
    document.head.appendChild(s);
  }

  // A photo's location: read the GPS position saved in a JPEG on the phone.
  // The photo is never sent anywhere.
  $("#photo-location").addEventListener("change", function (e) {
    var file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    status("Reading the photo…", false);
    var reader = new FileReader();
    reader.onload = function () {
      var gps = null;
      try { gps = readJpegGps(new DataView(reader.result)); } catch (err) { gps = null; }
      if (gps) setPin(gps.lat, gps.lng, "photo");
      else status("That photo has no location saved in it (phones often remove it). Try \"Use where I am now\" or the map.", true);
    };
    reader.onerror = function () { status("We couldn't read that photo. Try the map instead.", true); };
    reader.readAsArrayBuffer(file.slice(0, 256 * 1024));
  });

  // Minimal EXIF reader: finds the GPS latitude and longitude, or null.
  function readJpegGps(view) {
    if (view.getUint16(0) !== 0xFFD8) return null;
    var off = 2;
    while (off + 4 < view.byteLength) {
      var marker = view.getUint16(off);
      var len = view.getUint16(off + 2);
      if (marker === 0xFFE1 && view.getUint32(off + 4) === 0x45786966) return readTiffGps(view, off + 10);
      if ((marker & 0xFF00) !== 0xFF00 || marker === 0xFFDA) return null;
      off += 2 + len;
    }
    return null;
  }
  function readTiffGps(view, tiff) {
    var little = view.getUint16(tiff) === 0x4949;
    var u16 = function (o) { return view.getUint16(tiff + o, little); };
    var u32 = function (o) { return view.getUint32(tiff + o, little); };
    function entries(ifd) {
      var out = {}, n = u16(ifd);
      for (var i = 0; i < n; i++) { var e = ifd + 2 + i * 12; out[u16(e)] = e; }
      return out;
    }
    var ifd0 = entries(u32(4));
    if (!ifd0[0x8825]) return null;
    var gps = entries(u32(ifd0[0x8825] + 8));
    function ref(tag) { var e = gps[tag]; return e ? String.fromCharCode(view.getUint8(tiff + e + 8)) : ""; }
    function dms(tag) {
      var e = gps[tag]; if (!e) return null;
      var at = u32(e + 8), v = [];
      for (var i = 0; i < 3; i++) { var d = u32(at + i * 8 + 4); v.push(d ? u32(at + i * 8) / d : 0); }
      return v[0] + v[1] / 60 + v[2] / 3600;
    }
    var lat = dms(2), lng = dms(4);
    if (lat === null || lng === null || (lat === 0 && lng === 0)) return null;
    if (ref(1) === "S") lat = -lat;
    if (ref(3) === "W") lng = -lng;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return { lat: lat, lng: lng };
  }

  // ----- Checking ---------------------------------------------------------
  function phoneOk(p) { var d = p.replace(/[^\d]/g, ""); return d.length >= 7 && d.length <= 15 && /^[+\d\s().-]+$/.test(p); }
  function normEircode(v) {
    var c = v.toUpperCase().replace(/\s+/g, "");
    return c.length === 7 ? c.slice(0, 3) + " " + c.slice(3) : v.toUpperCase().trim();
  }

  function setErr(name, msg) {
    var field = form.querySelector('[data-field="' + name + '"]') || (form.elements[name] && form.elements[name].closest && form.elements[name].closest(".field"));
    if (!field) return;
    field.classList.toggle("invalid", !!msg);
    var e = $(".err", field);
    if (e) e.textContent = msg || "";
  }
  function setWhereError(msg) { $("#where-error").textContent = msg || ""; }

  // Updates, no updates, or (once the CRM accepts it, see config.js) anonymous.
  var anonymousOn = !!CONFIG.REPORT_ANONYMOUS;
  if (anonymousOn) $("#anon-choice").hidden = false;
  function followUp() {
    var v = (form.querySelector('input[name="follow_up"]:checked') || {}).value || "updates";
    return v === "anonymous" && !anonymousOn ? "updates" : v;
  }
  function showFollowUp() {
    var f = followUp();
    $("#contact-details").hidden = f === "anonymous";
    $("#contact-method").hidden = f !== "updates";
  }
  $all('input[name="follow_up"]', form).forEach(function (r) { r.addEventListener("change", showFollowUp); });
  showFollowUp();

  function values() {
    return {
      eircode: form.elements.eircode.value.trim() ? normEircode(form.elements.eircode.value) : "",
      area: form.elements.area.value.trim(),
      address: form.elements.address.value.trim(),
      condition: $all('input[name="condition"]:checked', form).map(function (c) { return c.value; }),
      empty_for: form.elements.empty_for.value,
      notes: form.elements.notes.value.trim(),
      first_name: form.elements.first_name.value.trim(),
      last_name: form.elements.last_name.value.trim(),
      email: form.elements.email.value.trim(),
      phone: form.elements.phone.value.trim(),
      follow_up: followUp(),
      contact_method: followUp() === "updates" ? (form.querySelector('input[name="contact_method"]:checked') || {}).value || "" : "",
      consent: form.elements.consent.checked ? "Yes" : "No",
    };
  }

  function validate() {
    var v = values(), errors = {};
    if (v.eircode && !EIRCODE_RE.test(v.eircode)) errors.eircode = "That Eircode doesn't look right. It has 7 characters, like R51 X458.";
    var where = !v.eircode && v.address.length < 5 && !pin ? "Please give an Eircode, describe where it is, or put a pin on the map." : "";
    var named = v.follow_up !== "anonymous";
    if (named && !v.first_name) errors.first_name = "Please enter your first name.";
    if (named && !v.last_name) errors.last_name = "Please enter your last name.";
    if (named && v.email && !EMAIL_RE.test(v.email)) errors.email = "That email address doesn't look right.";
    if (named && v.phone && !phoneOk(v.phone)) errors.phone = "That phone number doesn't look right.";
    if (named && !v.email && !v.phone) errors.email = v.follow_up === "no_updates"
      ? "Please give an email address or phone number. We'll only use it if we need more detail."
      : "Please give an email address or phone number.";
    if (v.follow_up === "updates" && !v.contact_method) errors.contact_method = "Please choose how you'd like us to contact you.";
    if (v.contact_method === "Email" && !v.email) errors.email = "Please add your email address, as you'd like a reply by email.";
    if ((v.contact_method === "Phone call" || v.contact_method === "Text message") && !v.phone) errors.phone = "Please add your phone number, as you'd like us to phone or text.";
    if (v.consent !== "Yes") errors.consent = "Please confirm we can use your details to follow up this report.";
    ["eircode", "first_name", "last_name", "email", "phone", "contact_method", "consent"].forEach(function (k) { setErr(k, errors[k]); });
    setWhereError(where);
    return { ok: !Object.keys(errors).length && !where, values: v };
  }

  form.addEventListener("input", function (e) { if (e.target.name) setErr(e.target.name, ""); if (/^(eircode|address)$/.test(e.target.name)) setWhereError(""); });
  form.addEventListener("change", function (e) { if (e.target.name) setErr(e.target.name, ""); });
  var notes = form.elements.notes;
  notes.addEventListener("input", function () { $("#notes-count").textContent = notes.value.length + " / 1500"; });

  // ----- The message the office receives ----------------------------------
  // Everything about the property goes into the message text, because that is
  // the only free-text field the CRM keeps. The first line becomes the case's
  // subject in the CRM.
  function message(v) {
    // The CRM's case title is the request type plus this first line (cut at
    // about 80 characters), and long messages show only their first 280
    // characters until opened, so the where comes first and short.
    var where = [v.address.split("\n")[0].trim(), v.area, v.eircode].filter(function (x, i, all) {
      return x && all.indexOf(x) === i && !(i > 0 && all[0].toLowerCase().indexOf(x.toLowerCase()) >= 0);
    }).join(", ") || (pin ? "map pin below" : "location not given");
    if (where.length > 64) where = where.slice(0, 63).replace(/[\s,]+\S*$/, "") + "…";
    var lines = ["Derelict home: " + where];
    lines.push("Eircode: " + (v.eircode || "not given"));
    lines.push(pin
      ? "Map: " + mapLink(pin) + " (pin " + SOURCES[pin.source] + (pin.accuracy ? ", about " + Math.round(pin.accuracy) + " m" : "") + ")"
      : "Map: no pin");
    lines.push("Address or directions: " + (v.address || "not given"));
    lines.push("Condition: " + (v.condition.length ? v.condition.join("; ") : "not given"));
    lines.push("Empty for: " + (v.empty_for || "not sure"));
    lines.push("Updates: " + ({ updates: "yes", no_updates: "no, the person doesn't want updates (contact only if more detail is needed)", anonymous: "none, reported anonymously" })[v.follow_up]);
    if (v.notes) lines.push("", "Notes:", v.notes);
    lines.push("", "Photos: not sent with this form. The person was offered an email to mail@ quoting the reference.");
    return lines.join("\n").slice(0, MAX_MESSAGE);
  }

  function renderReview(v) {
    var rows = [
      ["Area", v.area || "Not given"],
      ["Report", message(v)],
    ].concat(v.follow_up === "anonymous" ? [["You", "Anonymous: no name or contact details"]] : [
      ["Name", v.first_name + " " + v.last_name],
      ["Email", v.email || "Not given"],
      ["Phone", v.phone || "Not given"],
      v.follow_up === "updates" ? ["Contact me by", v.contact_method] : ["Updates", "No updates, thanks"],
    ]);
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
  }

  $("#to-review").addEventListener("click", function () {
    var r = validate();
    if (!r.ok) {
      var first = form.querySelector(".field.invalid input, .field.invalid textarea") || ($("#where-error").textContent ? form.elements.eircode : null);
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
    // Anonymous reports carry no name or contact details at all.
    var anon = v.follow_up === "anonymous";
    if (anon) payload.append("anonymous", "yes");
    payload.append("first_name", anon ? "" : v.first_name);
    payload.append("last_name", anon ? "" : v.last_name);
    payload.append("email", anon ? "" : v.email);
    payload.append("phone", anon ? "" : v.phone);
    payload.append("contact_method", v.contact_method);
    payload.append("updates", v.follow_up === "updates" ? "yes" : "no");
    payload.append("consent", v.consent);
    payload.append("description", text);
    payload.append("search_text", "Derelict home report form");
    payload.append("website", form.elements.website.value); // spam trap
    payload.append("elapsed_ms", String(Date.now() - startedAt));
    payload.append("page", location.href);

    // The CRM answers {ok, ref} or {ok: false, error}; its error text is written for the person.
    fetch(endpoint, { method: "POST", body: payload })
      .then(function (res) { return res.json().catch(function () { return null; }); })
      .then(function (data) {
        if (data && data.ok && data.ref) { done(data.ref, v, text, false); return; }
        failed(data && data.error);
      })
      .catch(function () { failed(null); });

    function failed(msg) {
      btn.disabled = false;
      btn.textContent = "Send report";
      errBox.textContent = (msg || "Sorry, your report couldn't be sent. Please check your connection and try again.") +
        " You can also email " + CONFIG.FALLBACK_EMAIL + " or phone " + CONFIG.OFFICE_PHONE + ".";
      errBox.hidden = false;
    }
  });

  function done(ref, v, text, preview) {
    $all(".form-step", form).forEach(function (s) { s.hidden = true; });
    var box = $("#success");
    box.hidden = false;
    $("#success-ref").textContent = ref;
    var reach = { "Email": "by email at " + v.email, "Phone call": "by phone on " + v.phone, "Text message": "by text on " + v.phone };
    $("#success-line").textContent = v.follow_up === "anonymous"
      ? "You reported this anonymously, so we can't tell you what happens. If you contact us about it later, please quote your reference."
      : v.follow_up === "no_updates"
        ? "You asked not to get updates, so we'll only contact you if we need more detail." + (v.email ? " You may get one email confirming we received your report." : "") + " Please quote your reference if you contact us about it."
        : "We'll be in touch " + (reach[v.contact_method] || "soon") + ". Please quote your reference if you contact us about it.";
    var to = CONFIG.FALLBACK_EMAIL || "mail@noelconnolly.ie";
    var subject = "Photos for derelict home report " + ref;
    var body = "Photos attached for my derelict home report, reference " + ref + ".\n\nWhere: " + (v.eircode || v.address || (pin ? mapLink(pin) : v.area)) + "\n";
    $("#photo-mail").href = "mailto:" + to + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
    if (preview) {
      $("#success-line").textContent = "Preview mode: nothing was sent. Below is what the office would receive.";
      $("#preview-mail").hidden = false;
      $("#preview-body").textContent = text;
    }
    box.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  startMap();
})();
