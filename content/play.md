---
title: Playground
summary: Write, check and run Nox programs in your browser, with nothing to install. The compiler runs on the page itself, so nothing you write is sent anywhere.
---
<div class="play-bar">
<h1>Playground</h1>
<button id="play-run" type="button" title="Compile and run (Ctrl+Enter)">Run</button>
<select id="play-mode" aria-label="Optimization"><option value="debug">Debug</option><option value="safe">Safe</option><option value="fast">Fast</option><option value="small">Small</option></select>
<select id="play-example" aria-label="Examples"><option value="">Examples…</option></select>
<button id="play-format" type="button">Format</button>
<button id="play-share" type="button">Copy link</button>
<img id="play-otus" src="brand/otus-reading.svg" alt="" title="Otus is reading" width="56" height="56"><span id="play-status" role="status">Loading the compiler…</span>
</div>
<div class="play-panes">
<div class="play-edit" id="play-edit"><pre id="play-hl" aria-hidden="true"></pre><textarea id="play-src" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="Nox source"></textarea></div>
<div class="play-out">
<div id="play-tabs" role="tablist"><button type="button" role="tab" data-tab="run" aria-selected="false">Output</button><button type="button" role="tab" data-tab="check" aria-selected="true">Problems</button><button type="button" role="tab" data-tab="audit" aria-selected="false">Audit</button><button type="button" role="tab" data-tab="c" aria-selected="false">C</button><select id="play-target" aria-label="Target of Problems, Audit and C" title="The target Problems, Audit and C are for"><option value="x86_64-linux">x86_64-linux</option><option value="x86_64-windows">x86_64-windows</option></select></div>
<div class="play-shown" id="play-shown">
<pre id="play-result" class="play-view" hidden></pre>
<pre id="play-view" class="play-view"></pre>
</div>
<details id="play-stdin" hidden><summary>Input</summary><textarea id="play-input" rows="4" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="Standard input" placeholder="What the program reads from standard input"></textarea></details>
</div>
</div>
<p class="play-note"><kbd>Ctrl</kbd>+<kbd>Enter</kbd> runs the program. The Nox compiler works here, in your browser: it turns your program into WebAssembly, and the page runs that, so nothing you write is sent anywhere. A program here has no threads, network, other processes or C libraries; <a href="install.html">install Nox</a> for those. <span id="play-version"></span></p>
<script src="code.js" defer></script>
<script src="play/play.js" defer></script>
