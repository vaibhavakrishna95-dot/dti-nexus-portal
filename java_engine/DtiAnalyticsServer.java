import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.*;65
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Advanced Java 17+ Analytics Microservice for the DTI Student & Career Portal.
 * Uses immutable records, Java Streams, CompletableFuture async pipelines,
 * and the built-in JDK HttpServer (zero external JAR dependencies).
 */
public final class DtiAnalyticsServer {

    private static final Map<String, Double> GRADE_POINTS = Map.of(
        "O", 10.0,
        "A+", 9.0,
        "A", 8.0,
        "B+", 7.0,
        "B", 6.0,
        "C", 5.0,
        "P", 4.0,
        "F", 0.0
    );

    public record SubjectInput(int semester, double credits, String grade) {}

    public record CgpaSummary(
        double totalCredits,
        double cgpa,
        Map<Integer, Double> semesterSgpa,
        String classification
    ) {}

    public static void main(String[] args) throws Exception {
        if (args.length >= 2 && "--cli-cgpa".equals(args[0])) {
            List<SubjectInput> items = parseSubjectArray(args[1]);
            CgpaSummary summary = computeCgpaAsync(items).join();
            System.out.println(toJson(summary));
            return;
        }

        int port = Integer.parseInt(System.getProperty("dti.java.port", "8090"));
        ExecutorService pool = Executors.newVirtualThreadPerTaskExecutor();
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", port), 0);
        server.setExecutor(pool);

        server.createContext("/health", exchange -> {
            String resp = "{\"ok\":true,\"engine\":\"Java-Analytics-HttpServer\",\"threads\":\"virtual\"}";
            sendJson(exchange, 200, resp);
        });

        server.createContext("/api/java/cgpa", exchange -> {
            if (!"POST".equalsIgnoreCase(exchange.getRequestMethod())) {
                sendJson(exchange, 405, "{\"error\":\"Method not allowed\"}");
                return;
            }
            String body = readBody(exchange.getRequestBody());
            List<SubjectInput> items = parseSubjectArray(body);
            CgpaSummary summary = computeCgpaAsync(items).join();
            sendJson(exchange, 200, toJson(summary));
        });

        server.start();
        System.out.println("DTI Java Analytics Server listening on http://127.0.0.1:" + port);
    }

    public static CompletableFuture<CgpaSummary> computeCgpaAsync(List<SubjectInput> items) {
        return CompletableFuture.supplyAsync(() -> {
            Map<Integer, List<SubjectInput>> bySemester = items.stream()
                .collect(Collectors.groupingBy(SubjectInput::semester, TreeMap::new, Collectors.toList()));

            Map<Integer, Double> semesterSgpa = new LinkedHashMap<>();
            double totalCredits = 0.0;
            double totalPoints = 0.0;

            for (Map.Entry<Integer, List<SubjectInput>> entry : bySemester.entrySet()) {
                double semCredits = entry.getValue().stream().mapToDouble(SubjectInput::credits).sum();
                double semPoints = entry.getValue().stream()
                    .mapToDouble(s -> s.credits() * GRADE_POINTS.getOrDefault(s.grade().toUpperCase(Locale.ROOT), 0.0))
                    .sum();
                double sgpa = semCredits > 0 ? round2(semPoints / semCredits) : 0.0;
                semesterSgpa.put(entry.getKey(), sgpa);
                totalCredits += semCredits;
                totalPoints += semPoints;
            }

            double cgpa = totalCredits > 0 ? round2(totalPoints / totalCredits) : 0.0;
            return new CgpaSummary(round2(totalCredits), cgpa, semesterSgpa, classify(cgpa));
        });
    }

    private static String classify(double cgpa) {
        if (cgpa >= 9.0) return "First Class with Distinction (Exemplary)";
        if (cgpa >= 8.0) return "First Class with Distinction";
        if (cgpa >= 7.0) return "First Class";
        if (cgpa >= 6.0) return "Second Class";
        if (cgpa > 0) return "Pass";
        return "No Grades Recorded";
    }

    private static double round2(double value) {
        return Math.round(value * 100.0) / 100.0;
    }

    private static List<SubjectInput> parseSubjectArray(String json) {
        List<SubjectInput> list = new ArrayList<>();
        Pattern objPattern = Pattern.compile("\\{([^}]*)\\}");
        Matcher m = objPattern.matcher(json);
        while (m.find()) {
            String block = m.group(1);
            int sem = extractInt(block, "semester", 1);
            double credits = extractDouble(block, "credits", 3.0);
            String grade = extractString(block, "grade", "A");
            if (block.contains("credits") || block.contains("grade")) {
                list.add(new SubjectInput(sem, credits, grade));
            }
        }
        return list;
    }

    private static int extractInt(String text, String key, int def) {
        Matcher m = Pattern.compile("\"" + key + "\"\\s*:\\s*(\\d+)").matcher(text);
        return m.find() ? Integer.parseInt(m.group(1)) : def;
    }

    private static double extractDouble(String text, String key, double def) {
        Matcher m = Pattern.compile("\"" + key + "\"\\s*:\\s*([0-9]+(?:\\.[0-9]+)?)").matcher(text);
        return m.find() ? Double.parseDouble(m.group(1)) : def;
    }

    private static String extractString(String text, String key, String def) {
        Matcher m = Pattern.compile("\"" + key + "\"\\s*:\\s*\"([^\"]+)\"").matcher(text);
        return m.find() ? m.group(1) : def;
    }

    private static String toJson(CgpaSummary s) {
        String semJson = s.semesterSgpa().entrySet().stream()
            .map(e -> "\"" + e.getKey() + "\":" + e.getValue())
            .collect(Collectors.joining(",", "{", "}"));
        return String.format(
            Locale.ROOT,
            "{\"total_credits\":%.2f,\"cgpa\":%.2f,\"semester_sgpa\":%s,\"classification\":\"%s\"}",
            s.totalCredits(),
            s.cgpa(),
            semJson,
            s.classification().replace("\"", "\\\"")
        );
    }

    private static String readBody(InputStream in) throws IOException {
        return new String(in.readAllBytes(), StandardCharsets.UTF_8);
    }

    private static void sendJson(HttpExchange exchange, int status, String json) throws IOException {
        byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
        exchange.sendResponseHeaders(status, bytes.length);
        try (OutputStream out = exchange.getResponseBody()) {
            out.write(bytes);
        }
    }
}
