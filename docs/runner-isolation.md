# Code runner isolation

The Solve page runs learner code in a worker owned by a sandboxed iframe.
The frame allows scripts and has an opaque origin. It cannot read the
application's cookies, storage or DOM. Its content security policy limits
network connections and script loading to the public language runtime CDNs.
The parent transfers requests and results over a dedicated message channel.
Stopping a run removes the frame and closes the channel.

The runtime tools still come from third parties. Review their availability,
licenses and supply-chain risk before a public launch. The allowed CDN hosts
can receive network metadata. Browser isolation depends on the browser's
sandbox and content security policy implementation. A failed isolated runtime
shows an error and does not fall back to running on the application's origin.

CheerpJ is loaded from its community CDN. The Solve, study-lab and transfer Java selectors include the
required “Built with CheerpJ” credit. Its published terms allow personal,
educational and one-person-company use, including paid software with credit.
Other business use may require an application licence. Confirm the owner's
actual eligibility before enabling commercial use. See the provider's
[licensing guidance](https://cheerpj.com/docs/licensing). Self-hosting the
runtime has separate terms and is not implemented here.

The first download and compilation have a four-minute limit. Once the runtime
is ready, tests have a 90-second limit. Learners can stop a run at any time.

The runners limit standard output and standard error to 256 KiB each per test.
A truncated result is reported as an error. The Java worker compiles learner
source and stores class files in memory. Each Java test uses a fresh class loader.
The Java helper is compiled to Java 17 bytecode and included with the worker.
After changing its source or the worker template, regenerate with JDK 17 or newer.

~~~powershell
npm.cmd run generate:java-runner
~~~

The standalone C++ and Python worker is generated from its TypeScript source.
After changing the source, run

~~~powershell
npm.cmd run generate:solution-runner
npm.cmd run build
~~~

The build checks that the generated file is current. To exercise the
isolation, failure, cancellation and retry paths with mocked runtimes, build
first and run

~~~powershell
python scripts/review-runner-isolation.py
~~~

Run `npm.cmd run test:runners` to check output limits, UTF-8 handling and the
Java compiler helper with local Python and Java runtimes.

The optional `--live-runtimes` flag downloads the real public toolchains using
synthetic code. It can transfer substantial data and requires network access.
