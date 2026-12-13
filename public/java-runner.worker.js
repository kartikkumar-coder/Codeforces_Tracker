/* Java 17 runs in an isolated worker so the editor remains responsive. */
importScripts('https://cjrtnc.leaningtech.com/5.0/loader.js');

const nativeLog = console.log.bind(console);
const nativeError = console.error.bind(console);
let activeRunId = '';
let javaReady = false;
let capturedLogs = [];
let capturedOutput = null;
let capturedExitCode = 0;

function captureConsole(method, original) {
  console[method] = (...args) => {
    const line = args.map((value) => String(value)).join(' ');
    const outputMarker = line.match(/CF_TRACKER_OUTPUT:([A-Za-z0-9+/=]*)/);
    const exitMarker = line.match(/CF_TRACKER_EXIT:([01])/);
    if (outputMarker) {
      try {
        capturedOutput = decodeURIComponent(escape(atob(outputMarker[1])));
      } catch {
        capturedOutput = atob(outputMarker[1]);
      }
      return;
    }
    if (exitMarker) {
      capturedExitCode = Number(exitMarker[1]);
      return;
    }
    if (activeRunId) capturedLogs.push(line);
    original(...args);
  };
}

captureConsole('log', nativeLog);
captureConsole('error', nativeError);

const runnerSource = `
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
public class Runner {
  public static void main(String[] args) {
    PrintStream realOut = System.out;
    PrintStream realErr = System.err;
    ByteArrayOutputStream captured = new ByteArrayOutputStream();
    System.setIn(new ByteArrayInputStream(args.length == 0 ? new byte[0] : args[0].getBytes(StandardCharsets.UTF_8)));
    System.setOut(new PrintStream(captured, true, StandardCharsets.UTF_8));
    boolean failed = false;
    try {
      Main.main(new String[0]);
    } catch (Throwable error) {
      failed = true;
      error.printStackTrace(realErr);
    } finally {
      System.setOut(realOut);
    }
    realOut.println("CF_TRACKER_OUTPUT:" + Base64.getEncoder().encodeToString(captured.toByteArray()));
    realOut.println("CF_TRACKER_EXIT:" + (failed ? "1" : "0"));
  }
}`;

self.addEventListener('message', (event) => {
  const request = event.data;
  if (!request || request.type !== 'run' || !Array.isArray(request.cases)) return;
  activeRunId = request.runId;
  capturedLogs = [];
  capturedOutput = null;

  void (async () => {
    try {
      self.postMessage({ type: 'status', message: 'Loading the Java 17 browser runtime…' });
      if (!javaReady) {
        await self.cheerpjInit({ version: 17 });
        javaReady = true;
      }

      self.cheerpOSAddStringFile('/str/Main.java', request.source);
      self.cheerpOSAddStringFile('/str/Runner.java', runnerSource);
      self.postMessage({ type: 'status', message: 'Compiling with Java 17…' });
      capturedLogs = [];
      const compileCode = await self.cheerpjRunMain(
        'com.sun.tools.javac.Main', '/str/', '-source', '17', '-target', '17', '-d', '/files',
        '/str/Main.java', '/str/Runner.java'
      );
      const compileOutput = capturedLogs.join('\n').trim();
      if (compileCode !== 0) throw new Error(compileOutput || 'The Java 17 compiler could not build this solution.');

      for (let index = 0; index < request.cases.length; index += 1) {
        const testCase = request.cases[index];
        self.postMessage({ type: 'status', message: `Running test ${index + 1} of ${request.cases.length}…` });
        capturedLogs = [];
        capturedOutput = null;
        capturedExitCode = 0;
        const started = performance.now();
        const exitCode = await self.cheerpjRunMain('Runner', '/files', testCase.input);
        const stderr = capturedLogs.join('\n').trim();
        self.postMessage({
          type: 'case', index: index + 1,
          result: {
            id: testCase.id, input: testCase.input, expected: testCase.expected,
            actual: capturedOutput ?? '', stderr, exitCode: capturedExitCode || exitCode,
            durationMs: Math.round(performance.now() - started),
          },
        });
      }
      self.postMessage({ type: 'complete' });
    } catch (error) {
      self.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
    } finally {
      activeRunId = '';
    }
  })();
});
