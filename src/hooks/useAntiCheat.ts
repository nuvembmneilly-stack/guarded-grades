import { useEffect, useRef, useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";

interface AntiCheatOptions {
  testId: string;
  studentId: string;
  maxTabSwitches: number;
  webcamIntervalSeconds: number;
  onTerminate: () => void;
}

export function useAntiCheat({ testId, studentId, maxTabSwitches, webcamIntervalSeconds, onTerminate }: AntiCheatOptions) {
  const [tabSwitches, setTabSwitches] = useState(0);
  const [webcamActive, setWebcamActive] = useState(false);
  const [showWarning, setShowWarning] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const intervalRef = useRef<number | null>(null);

  // Block copy/paste/cut/right-click/selection/print/dev tools
  useEffect(() => {
    const preventAction = (e: Event) => { e.preventDefault(); return false; };
    const preventKeys = (e: KeyboardEvent) => {
      // Block copy, paste, cut, select all
      if ((e.ctrlKey || e.metaKey) && ["c", "v", "x", "a", "p", "s"].includes(e.key.toLowerCase())) {
        e.preventDefault();
      }
      // Block F12, Ctrl+Shift+I (dev tools)
      if (e.key === "F12" || ((e.ctrlKey || e.metaKey) && e.shiftKey && ["i", "j", "c"].includes(e.key.toLowerCase()))) {
        e.preventDefault();
      }
      // Block Alt+Tab detection (log it)
      if (e.altKey && e.key === "Tab") {
        e.preventDefault();
      }
    };

    // Block drag events
    const preventDrag = (e: DragEvent) => { e.preventDefault(); };

    document.addEventListener("copy", preventAction);
    document.addEventListener("paste", preventAction);
    document.addEventListener("cut", preventAction);
    document.addEventListener("contextmenu", preventAction);
    document.addEventListener("selectstart", preventAction);
    document.addEventListener("keydown", preventKeys);
    document.addEventListener("dragstart", preventDrag);
    document.addEventListener("drop", preventDrag);

    // Block print
    const printStyle = document.createElement("style");
    printStyle.textContent = "@media print { body { display: none !important; } }";
    document.head.appendChild(printStyle);

    return () => {
      document.removeEventListener("copy", preventAction);
      document.removeEventListener("paste", preventAction);
      document.removeEventListener("cut", preventAction);
      document.removeEventListener("contextmenu", preventAction);
      document.removeEventListener("selectstart", preventAction);
      document.removeEventListener("keydown", preventKeys);
      document.removeEventListener("dragstart", preventDrag);
      document.removeEventListener("drop", preventDrag);
      document.head.removeChild(printStyle);
    };
  }, []);

  // Tab visibility + window blur detection
  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden) {
        triggerTabSwitch();
      }
    };

    const handleBlur = () => {
      // Window lost focus (minimize, alt-tab)
      triggerTabSwitch();
    };

    const triggerTabSwitch = () => {
      setTabSwitches(prev => {
        const newCount = prev + 1;
        // Log the tab switch
        supabase.from("activity_logs").insert({
          user_id: studentId,
          action: "tab_switch",
          details: { test_id: testId, count: newCount },
        });

        if (newCount >= maxTabSwitches) {
          onTerminate();
        } else {
          setShowWarning(true);
          setTimeout(() => setShowWarning(false), 5000);
        }
        return newCount;
      });
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("blur", handleBlur);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("blur", handleBlur);
    };
  }, [maxTabSwitches, onTerminate, studentId, testId]);

  // Webcam capture - default 20 seconds
  const startWebcam = useCallback(async () => {
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ video: true });
      }
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setWebcamActive(true);

      // Capture photos at interval (default 20 seconds)
      const interval = webcamIntervalSeconds > 0 ? webcamIntervalSeconds : 20;
      intervalRef.current = window.setInterval(async () => {
        if (!videoRef.current) return;
        const canvas = document.createElement("canvas");
        canvas.width = videoRef.current.videoWidth || 640;
        canvas.height = videoRef.current.videoHeight || 480;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(videoRef.current, 0, 0);

        canvas.toBlob(async (blob) => {
          if (!blob) return;
          const fileName = `${studentId}/${testId}/${Date.now()}.jpg`;
          const { error } = await supabase.storage
            .from("exam_photos")
            .upload(fileName, blob, { contentType: "image/jpeg" });
          
          if (!error) {
            const { data: urlData } = supabase.storage.from("exam_photos").getPublicUrl(fileName);
            await supabase.from("exam_photos").insert({
              student_id: studentId,
              test_id: testId,
              photo_url: urlData.publicUrl,
            });
          }
        }, "image/jpeg", 0.7);
      }, interval * 1000);
    } catch {
      setWebcamActive(false);
    }
  }, [studentId, testId, webcamIntervalSeconds]);

  const stopWebcam = useCallback(() => {
    if (intervalRef.current) clearInterval(intervalRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
    }
    setWebcamActive(false);
  }, []);

  return { tabSwitches, webcamActive, showWarning, videoRef, startWebcam, stopWebcam };
}
