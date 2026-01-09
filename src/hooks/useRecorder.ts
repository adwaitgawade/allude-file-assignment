'use client';

import { useState, useRef, useCallback, useEffect } from 'react';

type RecorderState = 'idle' | 'recording' | 'stopped';

interface UseRecorderReturn {
    state: RecorderState;
    previewRef: React.RefObject<HTMLVideoElement | null>;
    startRecording: () => Promise<void>;
    stopRecording: () => Promise<Blob | null>;
    isSupported: boolean;
    isCheckingSupport: boolean;
    error: string | null;
}

/**
 * Get the best supported MIME type for video recording
 */
function getSupportedMimeType(): string {
    if (typeof window === 'undefined') return '';

    const types = [
        'video/mp4',
        'video/webm;codecs=vp9',
        'video/webm;codecs=vp8',
        'video/webm',
    ];

    for (const type of types) {
        if (MediaRecorder.isTypeSupported(type)) {
            return type;
        }
    }
    return '';
}

/**
 * Custom hook for video recording using MediaRecorder API
 */
export function useRecorder(): UseRecorderReturn {
    const [state, setState] = useState<RecorderState>('idle');
    const [error, setError] = useState<string | null>(null);
    const [isSupported, setIsSupported] = useState(true); // Assume supported initially
    const [isCheckingSupport, setIsCheckingSupport] = useState(true);

    const previewRef = useRef<HTMLVideoElement | null>(null);
    const mediaStreamRef = useRef<MediaStream | null>(null);
    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const chunksRef = useRef<Blob[]>([]);

    // Check browser support only on client-side
    useEffect(() => {
        const supported = !!(
            typeof window !== 'undefined' &&
            typeof navigator.mediaDevices?.getUserMedia === 'function' &&
            window.MediaRecorder
        );
        setIsSupported(supported);
        setIsCheckingSupport(false);
    }, []);

    const initCamera = useCallback(async () => {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: {
                    facingMode: 'environment',
                    width: { ideal: 1280 },
                    height: { ideal: 720 }
                },
                audio: true
            });

            mediaStreamRef.current = stream;

            if (previewRef.current) {
                previewRef.current.srcObject = stream;
            }

            return stream;
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Camera initialization failed';
            setError(message);
            throw err;
        }
    }, []);

    const startRecording = useCallback(async () => {
        setError(null);

        try {
            // Initialize camera if not already done
            if (!mediaStreamRef.current) {
                await initCamera();
            }

            if (!mediaStreamRef.current) {
                throw new Error('Camera not available');
            }

            chunksRef.current = [];

            const mimeType = getSupportedMimeType();
            const options = mimeType ? { mimeType } : {};

            const recorder = new MediaRecorder(mediaStreamRef.current, options);
            mediaRecorderRef.current = recorder;

            recorder.ondataavailable = (event) => {
                if (event.data && event.data.size > 0) {
                    chunksRef.current.push(event.data);
                }
            };

            recorder.onerror = (event) => {
                setError('Recording error occurred');
                console.error('MediaRecorder error:', event);
            };

            // Collect data every second for memory efficiency
            recorder.start(1000);
            setState('recording');

        } catch (err) {
            const message = err instanceof Error ? err.message : 'Failed to start recording';
            setError(message);
            throw err;
        }
    }, [initCamera]);

    const stopRecording = useCallback(async (): Promise<Blob | null> => {
        return new Promise((resolve) => {
            const recorder = mediaRecorderRef.current;

            if (!recorder || recorder.state === 'inactive') {
                resolve(null);
                return;
            }

            recorder.onstop = () => {
                if (chunksRef.current.length === 0) {
                    resolve(null);
                    return;
                }

                const mimeType = recorder.mimeType || 'video/webm';
                const blob = new Blob(chunksRef.current, { type: mimeType });
                chunksRef.current = [];
                setState('stopped');
                resolve(blob);
            };

            recorder.stop();
        });
    }, []);

    return {
        state,
        previewRef,
        startRecording,
        stopRecording,
        isSupported,
        isCheckingSupport,
        error
    };
}
