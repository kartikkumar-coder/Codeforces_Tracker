import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.OutputStream;
import java.io.PrintStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.lang.reflect.InvocationTargetException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import javax.tools.FileObject;
import javax.tools.ForwardingJavaFileManager;
import javax.tools.JavaCompiler;
import javax.tools.JavaFileObject;
import javax.tools.SimpleJavaFileObject;
import javax.tools.StandardJavaFileManager;
import javax.tools.ToolProvider;

/** Compiles and runs one source entirely in memory in the isolated browser JVM. */
public final class CompileRunner {
    private static final class MemoryFile extends SimpleJavaFileObject {
        final String source;
        final ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        MemoryFile(String name, Kind kind, String source) {
            super(URI.create("memory:///" + name.replace('.', '/') + kind.extension), kind);
            this.source = source;
        }
        @Override public CharSequence getCharContent(boolean ignoreErrors) { return source; }
        @Override public OutputStream openOutputStream() { return bytes; }
    }

    private static final class LimitedOutput extends OutputStream {
        final ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        boolean truncated;
        @Override public void write(int value) {
            if (bytes.size() < 262144) bytes.write(value);
            else truncated = true;
        }
        @Override public void write(byte[] data, int offset, int length) {
            int remaining = Math.min(length, 262144 - bytes.size());
            bytes.write(data, offset, remaining);
            if (remaining < length) truncated = true;
        }
    }

    private static String encode(byte[] bytes) {
        return Base64.getEncoder().encodeToString(bytes);
    }

    public static void main(String[] args) throws Exception {
        JavaCompiler compiler = ToolProvider.getSystemJavaCompiler();
        if (compiler == null) throw new IllegalStateException("Java compiler is unavailable.");
        Map<String, MemoryFile> classes = new HashMap<>();
        StringWriter diagnostics = new StringWriter();
        try (StandardJavaFileManager standard = compiler.getStandardFileManager(null, null, StandardCharsets.UTF_8);
             ForwardingJavaFileManager<StandardJavaFileManager> manager =
                 new ForwardingJavaFileManager<StandardJavaFileManager>(standard) {
                     @Override public JavaFileObject getJavaFileForOutput(
                             Location location, String name, JavaFileObject.Kind kind, FileObject sibling) {
                         MemoryFile file = new MemoryFile(name, kind, null);
                         classes.put(name, file);
                         return file;
                     }
                 }) {
            boolean compiled = compiler.getTask(new PrintWriter(diagnostics), manager, null,
                List.of("-proc:none", "-source", "17", "-target", "17", "-classpath", "/str/"),
                null, List.of(new MemoryFile("Main", JavaFileObject.Kind.SOURCE, args[0]))).call();
            if (!compiled) {
                System.out.println("CF_TRACKER_COMPILE_ERROR:" +
                    encode(diagnostics.toString().getBytes(StandardCharsets.UTF_8)));
                return;
            }
        }
        System.out.println("CF_TRACKER_READY");
        PrintStream originalOut = System.out, originalErr = System.err;
        var originalIn = System.in;
        for (int index = 1; index < args.length; index++) {
            LimitedOutput out = new LimitedOutput(), err = new LimitedOutput();
            long started = System.nanoTime();
            int exit = 0;
            try {
                System.setIn(new ByteArrayInputStream(args[index].getBytes(StandardCharsets.UTF_8)));
                System.setOut(new PrintStream(out, true, StandardCharsets.UTF_8));
                System.setErr(new PrintStream(err, true, StandardCharsets.UTF_8));
                ClassLoader loader = new ClassLoader(CompileRunner.class.getClassLoader()) {
                    @Override protected Class<?> findClass(String name) throws ClassNotFoundException {
                        MemoryFile file = classes.get(name);
                        if (file == null) throw new ClassNotFoundException(name);
                        byte[] bytes = file.bytes.toByteArray();
                        return defineClass(name, bytes, 0, bytes.length);
                    }
                };
                Class.forName("Main", true, loader).getMethod("main", String[].class)
                    .invoke(null, (Object) new String[0]);
            } catch (Throwable error) {
                exit = 1;
                Throwable cause = error instanceof InvocationTargetException && error.getCause() != null
                    ? error.getCause() : error;
                cause.printStackTrace(System.err);
            } finally {
                System.setIn(originalIn);
                System.setOut(originalOut);
                System.setErr(originalErr);
            }
            if (out.truncated || err.truncated) exit = 1;
            String errorText = err.bytes.toString(StandardCharsets.UTF_8) +
                (out.truncated || err.truncated ? "\nOutput exceeded the browser runner limit." : "");
            originalOut.println("CF_TRACKER_CASE:" + (index - 1) + ":" + exit + ":" +
                Math.round((System.nanoTime() - started) / 1_000_000.0) + ":" +
                encode(out.bytes.toByteArray()) + ":" + encode(errorText.getBytes(StandardCharsets.UTF_8)));
        }
    }
}
