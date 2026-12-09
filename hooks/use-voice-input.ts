import { useState, useRef, useEffect, useCallback } from "react";
import { Alert } from "react-native";
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from "expo-speech-recognition";

export type VoiceState = "idle" | "listening" | "done";

const START_BASE = {
  interimResults: false,
  maxAlternatives: 1,
  continuous: false,  // single utterance — session closes after user stops speaking
} as const;

export function useVoiceInput(onTranscript: (transcript: string) => void) {
  const [voiceState, setVoiceState] = useState<VoiceState>("idle");

  const callbackRef   = useRef(onTranscript);
  const langRef       = useRef("en-IN");
  const restartingRef = useRef(false); // true while falling back en-IN → en-US
  const listeningRef  = useRef(false);
  const doneTimerRef  = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => { callbackRef.current = onTranscript; }, [onTranscript]);

  useEffect(() => () => {
    if (doneTimerRef.current)    clearTimeout(doneTimerRef.current);
    if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
    if (listeningRef.current) {
      listeningRef.current = false;
      ExpoSpeechRecognitionModule.abort();
    }
  }, []);

  useSpeechRecognitionEvent("result", (event) => {
    const transcript = event.results[0]?.transcript;
    if (event.isFinal && transcript) {
      callbackRef.current(transcript);
      setVoiceState("done");
      // Flash "done" for 1 s, then go idle — user taps again to add more
      if (doneTimerRef.current) clearTimeout(doneTimerRef.current);
      doneTimerRef.current = setTimeout(() => {
        doneTimerRef.current = null;
        setVoiceState((s) => (s === "done" ? "idle" : s));
      }, 1000);
    }
  });

  useSpeechRecognitionEvent("end", () => {
    if (!restartingRef.current) {
      listeningRef.current = false;
    }
    setVoiceState((s) => {
      if (s === "done")          return s; // 1 s timeout above handles this
      if (restartingRef.current) return s; // language-fallback restart in flight
      return "idle";                       // silence / no-speech / explicit stop
    });
  });

  useSpeechRecognitionEvent("error", (event) => {
    console.warn("Voice error:", event.error, event.message);

    if (event.error === "language-not-supported" && langRef.current === "en-IN") {
      langRef.current = "en-US";
      restartingRef.current = true;
      if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
      restartTimerRef.current = setTimeout(() => {
        restartTimerRef.current = null;
        restartingRef.current = false;
        listeningRef.current = true;
        ExpoSpeechRecognitionModule.start({ ...START_BASE, lang: "en-US" });
      }, 150);
      return;
    }

    if (event.error === "not-allowed") {
      listeningRef.current = false;
      Alert.alert(
        "Permission required",
        "Microphone access is needed for voice input. Enable it in Android Settings → Apps → Financial Tracker → Permissions.",
      );
      setVoiceState("idle");
      return;
    }

    if (event.error === "network") {
      listeningRef.current = false;
      Alert.alert(
        "No connection",
        "Speech recognition needs internet on this device. Check your connection and try again.",
      );
      setVoiceState("idle");
      return;
    }

    // Fatal (service-not-allowed, audio-capture, …)
    if (event.error !== "no-speech" && event.error !== "aborted") {
      listeningRef.current = false;
      Alert.alert(
        "Microphone unavailable",
        "Speech recognition could not start on this device. Try restarting the app.",
      );
      setVoiceState("idle");
    }
    // no-speech / aborted: non-fatal, end event sets state to idle
  });

  const startListening = useCallback(async () => {
    const { granted } = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!granted) {
      Alert.alert(
        "Permission required",
        "Microphone access is needed for voice input. Enable it in Android Settings → Apps → Financial Tracker → Permissions.",
      );
      return;
    }
    langRef.current       = "en-IN";
    restartingRef.current = false;
    listeningRef.current  = true;
    setVoiceState("listening");
    ExpoSpeechRecognitionModule.start({ ...START_BASE, lang: "en-IN" });
  }, []);

  const stopListening = useCallback(() => {
    listeningRef.current = false;
    ExpoSpeechRecognitionModule.stop();
    setVoiceState("idle");
  }, []);

  return { voiceState, startListening, stopListening };
}
