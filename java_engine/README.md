# DTI Advanced Java Analytics Engine
t
This module implements an asynchronous Java 21 analytics microservice using:
- Immutable Java `record` types (`SubjectInput`, `CgpaSummary`)
- `CompletableFuture` + `Executors.newVirtualThreadPerTaskExecutor()`
- Java Streams grouping & weighted GPA aggregation 
- Built-in `com.sun.net.httpserver.HttpServer` (no external Maven/Gradle dependencies)

## Compile & Run (when JDK 21+ is installed)
```powershell
cd java_engine
javac DtiAnalyticsServer.java
java DtiAnalyticsServer
```

Once running on `http://127.0.0.1:8090`, the Flask server automatically routes CGPA calculations through the Java HTTP engine (`JavaEngineBridge`). When a local JDK is not installed, Flask seamlessly uses the `Advanced Python Analytics Engine`.
