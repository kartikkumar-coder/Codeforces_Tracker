# Practice across languages

The Solve editor offers starter templates for C++17, Python 3 and Java 17. A saved draft for a problem and language always takes precedence over its starter. Switching the reference language in **Language study** leaves the editor unchanged.

For 4A, 580A and 279B, the reference panel includes original worked examples in all three languages and the algorithm's complexity. Other problems show a starter and input guidance. Copying a reference is an explicit clipboard action. Check the problem statement and constraints before applying any example.

Local test feedback explains token comparison, the first differing token, missing expected output and runtime errors. The existing isolated browser workers and their time limit still apply. C++ threading and exceptions are unavailable in the browser, and browser runtime speed can differ from Codeforces. Official submission still requires confirmation.

Run `npm run test:language-examples` with a C++17 compiler, Python 3 and a JDK supporting `--release 17` on the path. `CXX`, `PYTHON`, `JAVAC` and `JAVA` can select executables. The script compiles the displayed examples and checks controlled inputs in a temporary directory.
