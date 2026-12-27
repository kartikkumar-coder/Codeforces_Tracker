# Editor loading

The Solve page starts a usable editor while loading syntax highlighting for
the selected language. Switching languages keeps the editor mounted and ignores
older syntax responses. If highlighting fails, editing remains available. Retry
the load or copy the code before reloading the page.

## Local verification

~~~powershell
npm.cmd run build
python scripts/review-solve-browser.py
~~~

The browser review requires Python Playwright and Chrome. An optional
`--baseline-dist` argument compares a separately built baseline.

On the local controlled fixture, the baseline at `99de112` loaded 11 JavaScript
files totaling 389,066 gzip bytes on the Solve route. The split version loaded
14 files totaling 352,683 gzip bytes. The comparison compresses each served
JavaScript response separately and includes shared page code. It does not
measure real network latency or production cache behavior.

The Solve chunk itself changed from 664.29 kB to 134.20 kB in these builds.
Language packages are fetched separately as needed. This increases the number
of requests on the first visit and can delay highlighting on a slow connection.
The editor remains usable during that delay.
