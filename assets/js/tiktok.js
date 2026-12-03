// Click-to-load TikTok feed. Nothing is fetched from TikTok until the visitor
// presses the button, so the site stays cookie-free by default.
(function () {
  var button = document.getElementById("tiktok-load");
  var target = document.getElementById("tiktok-embed");
  if (!button || !target) return;
  button.addEventListener("click", function () {
    button.remove();
    var quote = document.createElement("blockquote");
    quote.className = "tiktok-embed";
    quote.setAttribute("cite", "https://www.tiktok.com/@cllrnoel");
    quote.setAttribute("data-unique-id", "cllrnoel");
    quote.setAttribute("data-embed-type", "creator");
    quote.style.maxWidth = "780px";
    quote.style.minWidth = "288px";
    var section = document.createElement("section");
    var link = document.createElement("a");
    link.href = "https://www.tiktok.com/@cllrnoel";
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = "@cllrnoel on TikTok";
    section.appendChild(link);
    quote.appendChild(section);
    target.appendChild(quote);
    var script = document.createElement("script");
    script.src = "https://www.tiktok.com/embed.js";
    script.async = true;
    document.body.appendChild(script);
  });
})();
