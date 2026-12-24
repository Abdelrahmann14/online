@echo off
rem Local dev backend launcher (used by .claude/launch.json "api").
rem Temurin 21: the IntelliJ JBR path in the system JAVA_HOME no longer exists.
set "JAVA_HOME=C:\Users\Abd ElRahman\jdk21\jdk-21.0.12.1+1"
rem Portable dev Postgres runs on 5433: 5432 is held by the installed PostgreSQL service.
set "DB_PORT=5433"
rem Started from the project root by the launcher.
cd /d online-server || exit /b 1
call .\mvnw.cmd spring-boot:run "-Dspring-boot.run.jvmArguments=-Djdk.net.unixdomain.tmpdir=C:\no-such-dir"
