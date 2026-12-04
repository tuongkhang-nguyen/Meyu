package com.littleenglishquest;

import static org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.FutureTask;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

final class RaceSpeech {
    private static final int MAX_WAVE_BYTES = 1_000_000;
    private static final Semaphore SPEECH_SLOTS = new Semaphore(2);
    private static final String WINDOWS_SCRIPT = """
        $ErrorActionPreference = 'Stop'
        Add-Type -AssemblyName System.Speech
        $text = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::ReadLine()))
        $speech = New-Object System.Speech.Synthesis.SpeechSynthesizer
        $voice = $speech.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -like 'en-*' } | Select-Object -First 1
        if (-not $voice) { exit 1 }
        $speech.SelectVoice($voice.VoiceInfo.Name)
        $stream = New-Object System.IO.MemoryStream
        $speech.Rate = -2
        $speech.SetOutputToWaveStream($stream)
        $speech.Speak($text)
        $speech.SetOutputToNull()
        $stream.WriteTo([Console]::OpenStandardOutput())
        $speech.Dispose()
        $stream.Dispose()
        """;

    static byte[] wave(String word) {
        if (!SPEECH_SLOTS.tryAcquire()) throw unavailable();
        try {
            var text = word.getBytes(StandardCharsets.UTF_8);
            boolean windows = System.getProperty("os.name").toLowerCase(Locale.ROOT).startsWith("windows");
            if (windows) return render(List.of("powershell.exe", "-NoLogo", "-NoProfile", "-NonInteractive", "-Command", WINDOWS_SCRIPT),
                (Base64.getEncoder().encodeToString(text) + "\n").getBytes(StandardCharsets.US_ASCII));
            for (String binary : List.of("espeak-ng", "espeak")) {
                try {
                    return render(List.of(binary, "--stdout", "-v", "en-us", "-s", "145", "--stdin"), text);
                } catch (IOException unavailable) {
                    // Try the system's other compatible speech executable.
                }
            }
            throw unavailable();
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw unavailable();
        } catch (IOException | ExecutionException | TimeoutException failed) {
            throw unavailable();
        } finally {
            SPEECH_SLOTS.release();
        }
    }

    private static byte[] render(List<String> command, byte[] input)
            throws IOException, ExecutionException, TimeoutException, InterruptedException {
        var process = new ProcessBuilder(command).redirectError(ProcessBuilder.Redirect.DISCARD).start();
        try {
            var output = new FutureTask<>(() -> {
                try (var stream = process.getInputStream()) { return stream.readNBytes(MAX_WAVE_BYTES + 1); }
            });
            Thread.startVirtualThread(output);
            try (var stream = process.getOutputStream()) { stream.write(input); }
            if (!process.waitFor(5, TimeUnit.SECONDS)) throw new TimeoutException();
            var wave = output.get(1, TimeUnit.SECONDS);
            if (process.exitValue() != 0 || wave.length <= 44 || wave.length > MAX_WAVE_BYTES
                || wave[0] != 'R' || wave[1] != 'I' || wave[2] != 'F' || wave[3] != 'F') throw new IOException("Invalid speech output");
            return wave;
        } finally {
            if (process.isAlive()) process.destroyForcibly();
        }
    }

    private static RoomError unavailable() { return new RoomError(SERVICE_UNAVAILABLE, "RACE_AUDIO_UNAVAILABLE"); }
}
