<div class="play-bar">
<h1>Playground</h1>
<select id="play-example" aria-label="Examples"><option value="">Examples…</option></select>
<select id="play-target" aria-label="Target"><option value="x86_64-linux">x86_64-linux</option><option value="x86_64-windows">x86_64-windows</option></select>
<button id="play-format" type="button">Format</button>
<button id="play-share" type="button">Copy link</button>
<img id="play-otus" src="brand/otus-reading.svg" alt="" title="Otus is reading" width="56" height="56"><span id="play-status" role="status">Loading the compiler…</span>
</div>
<div class="play-panes">
<div class="play-edit"><pre id="play-hl" aria-hidden="true"></pre><textarea id="play-src" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="Nox source"></textarea></div>
<div class="play-out">
<div id="play-tabs" role="tablist"><button type="button" role="tab" data-tab="check" aria-selected="true">Problems</button><button type="button" role="tab" data-tab="audit" aria-selected="false">Audit</button><button type="button" role="tab" data-tab="c" aria-selected="false">C</button></div>
<pre id="play-view" class="play-view"></pre>
</div>
</div>
<p class="play-note">The Nox compiler runs here, in your browser, as WebAssembly: your program is never sent anywhere. It checks as you type, formats with <kbd>Format</kbd>, lists the unsafe operations <code>nox audit</code> would, and shows the C it compiles to. Running programs comes with the compiler's own WebAssembly output; until then, <a href="install.html">install Nox</a>, which takes a minute. <kbd>Ctrl</kbd>+<kbd>Enter</kbd> checks again.</p>
<script src="play/play.js" defer></script>
