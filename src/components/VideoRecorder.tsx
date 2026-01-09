'use client';

import { useState, useEffect } from 'react';
import { useRecorder } from '@/hooks/useRecorder';
import { useIndexedDB } from '@/hooks/useIndexedDB';

export default function VideoRecorder() {
    const [isInitialized, setIsInitialized] = useState(false);
    const [simulateFailure, setSimulateFailure] = useState(false);
    const [uploadingId, setUploadingId] = useState<number | null>(null);
    const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
    const [playingVideo, setPlayingVideo] = useState<{ url: string; name: string } | null>(null);

    const { state, previewRef, startRecording, stopRecording, isSupported, isCheckingSupport, error: recorderError } = useRecorder();
    const { videos, saveVideo, getVideo, updateStatus, deleteVideo, isLoading } = useIndexedDB();

    // Initialize camera on mount
    useEffect(() => {
        if (isCheckingSupport || !isSupported) return;

        const initCamera = async () => {
            try {
                const stream = await navigator.mediaDevices.getUserMedia({
                    video: { facingMode: 'environment' },
                    audio: true
                });
                if (previewRef.current) {
                    previewRef.current.srcObject = stream;
                }
                setIsInitialized(true);
                showToast('Ready to record!', 'success');
            } catch (err) {
                console.error('Camera init error:', err);
                showToast('Failed to access camera', 'error');
            }
        };

        initCamera();
    }, [previewRef, isCheckingSupport, isSupported]);

    const showToast = (message: string, type: 'success' | 'error' | 'info') => {
        setToast({ message, type });
        setTimeout(() => setToast(null), 3000);
    };

    const handleStartRecording = async () => {
        try {
            await startRecording();
            showToast('Recording started...', 'info');
        } catch (err) {
            showToast('Failed to start recording', 'error');
        }
    };

    const handleStopRecording = async () => {
        try {
            showToast('Saving video...', 'info');
            const blob = await stopRecording();

            if (blob) {
                await saveVideo(blob);
                showToast('✅ Video saved locally!', 'success');
            }
        } catch (err) {
            showToast('Failed to save recording', 'error');
        }
    };

    const handleUpload = async (id: number) => {
        try {
            setUploadingId(id);
            await updateStatus(id, 'uploading');

            if (simulateFailure) {
                // Simulate failure
                await new Promise(resolve => setTimeout(resolve, 1500));
                throw new Error('Upload failed (simulated)');
            }

            const video = await getVideo(id);
            if (!video) throw new Error('Video not found');

            const formData = new FormData();
            const extension = video.mimeType.includes('mp4') ? 'mp4' : 'webm';
            formData.append('video', video.blob, `recording.${extension}`);

            const response = await fetch('/api/upload', {
                method: 'POST',
                body: formData
            });

            const result = await response.json();

            if (!result.success) {
                throw new Error(result.message || 'Upload failed');
            }

            await updateStatus(id, 'uploaded', result.data.url);
            showToast('✅ Video uploaded to S3!', 'success');

        } catch (err) {
            await updateStatus(id, 'failed');
            showToast(`❌ ${err instanceof Error ? err.message : 'Upload failed'}. Video safe locally!`, 'error');
        } finally {
            setUploadingId(null);
        }
    };

    const handleDelete = async (id: number) => {
        if (!confirm('Delete this video?')) return;
        await deleteVideo(id);
        showToast('Video deleted', 'info');
    };

    const handlePlay = async (id: number) => {
        const video = await getVideo(id);
        if (video) {
            const url = URL.createObjectURL(video.blob);
            setPlayingVideo({ url, name: video.name || 'Video' });
        }
    };

    const closePlayback = () => {
        if (playingVideo) {
            URL.revokeObjectURL(playingVideo.url);
            setPlayingVideo(null);
        }
    };

    const formatSize = (bytes: number) => (bytes / 1024 / 1024).toFixed(2) + ' MB';
    const formatDate = (timestamp: number) => new Date(timestamp).toLocaleString();

    // Show loading while checking browser support
    if (isCheckingSupport) {
        return (
            <div className="min-h-screen bg-gray-900 text-white flex items-center justify-center p-4">
                <p className="text-center text-gray-400">Loading...</p>
            </div>
        );
    }

    if (!isSupported) {
        return (
            <div className="min-h-screen bg-gray-900 text-white flex items-center justify-center p-4">
                <p className="text-center text-red-400">
                    Video recording is not supported in this browser.
                </p>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-gray-900 text-white">
            <div className="max-w-lg mx-auto p-4 pb-8">
                {/* Header */}
                <header className="text-center py-4 mb-4">
                    <h1 className="text-2xl font-bold bg-linear-to-r from-purple-400 to-purple-600 bg-clip-text text-transparent">
                        📹 Allude Video Uploader
                    </h1>
                    <p className="text-sm text-gray-400 mt-1">File Upload</p>
                </header>

                {/* Camera Preview */}
                <section className="mb-5">
                    <div className="relative aspect-video bg-gray-800 rounded-2xl overflow-hidden shadow-xl">
                        <video
                            ref={previewRef}
                            autoPlay
                            playsInline
                            muted
                            className="w-full h-full object-cover"
                        />
                        {state === 'recording' && (
                            <div className="absolute top-3 right-3 bg-red-500 text-white px-3 py-1 rounded-full text-xs font-semibold flex items-center gap-2 animate-pulse">
                                <span className="w-2 h-2 bg-white rounded-full" />
                                REC
                            </div>
                        )}
                    </div>
                </section>

                {/* Controls */}
                <section className="mb-5">
                    <div className="flex gap-3 mb-4">
                        {state !== 'recording' ? (
                            <button
                                onClick={handleStartRecording}
                                disabled={!isInitialized}
                                className="flex-1 py-4 px-6 bg-linear-to-r from-purple-500 to-purple-700 rounded-xl font-semibold disabled:opacity-50 transition-all hover:scale-[1.02] active:scale-[0.98]"
                            >
                                ⏺ Start Recording
                            </button>
                        ) : (
                            <button
                                onClick={handleStopRecording}
                                className="flex-1 py-4 px-6 bg-linear-to-r from-red-500 to-red-700 rounded-xl font-semibold transition-all hover:scale-[1.02] active:scale-[0.98]"
                            >
                                ⏹ Stop Recording
                            </button>
                        )}
                    </div>

                    {/* Simulate Failure Toggle */}
                    <div className="bg-gray-800 rounded-xl p-4">
                        <label className="flex items-center gap-3 cursor-pointer text-gray-300">
                            <input
                                type="checkbox"
                                checked={simulateFailure}
                                onChange={(e) => setSimulateFailure(e.target.checked)}
                                className="w-5 h-5 rounded accent-red-500"
                            />
                            Simulate Upload Failure
                        </label>
                    </div>
                </section>

                {/* Video List */}
                <section className="bg-gray-800 rounded-2xl p-5">
                    <h2 className="text-lg font-semibold mb-1">📁 Stored Videos</h2>
                    <p className="text-xs text-gray-400 mb-4">Videos saved locally on this device</p>

                    {isLoading ? (
                        <p className="text-center py-8 text-gray-500">Loading...</p>
                    ) : videos.length === 0 ? (
                        <p className="text-center py-8 text-gray-500 italic">No videos recorded yet</p>
                    ) : (
                        <div className="space-y-3">
                            {videos.map((video) => (
                                <div
                                    key={video.id}
                                    className="bg-gray-700 rounded-xl p-4 flex items-center gap-3"
                                >
                                    <div className="w-14 h-10 bg-gray-600 rounded-lg flex items-center justify-center text-2xl shrink-0">
                                        🎬
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <p className="font-medium text-sm truncate">{video.name}</p>
                                        <p className="text-xs text-gray-400">
                                            {formatDate(video.timestamp)} • {formatSize(video.size)}
                                        </p>
                                        <StatusBadge status={video.status} />
                                    </div>
                                    <div className="flex gap-2 shrink-0">
                                        <button
                                            onClick={() => handlePlay(video.id)}
                                            className="p-2 bg-green-600 rounded-lg text-sm hover:bg-green-500"
                                            title="Play"
                                        >
                                            ▶
                                        </button>
                                        {(video.status === 'pending' || video.status === 'failed') && (
                                            <button
                                                onClick={() => handleUpload(video.id)}
                                                disabled={uploadingId === video.id}
                                                className="p-2 bg-purple-600 rounded-lg text-sm hover:bg-purple-500 disabled:opacity-50"
                                                title="Upload"
                                            >
                                                {uploadingId === video.id ? '...' : '⬆'}
                                            </button>
                                        )}
                                        <button
                                            onClick={() => handleDelete(video.id)}
                                            className="p-2 bg-transparent border border-red-500 text-red-500 rounded-lg text-sm hover:bg-red-500 hover:text-white"
                                            title="Delete"
                                        >
                                            🗑
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </section>

                {/* Playback Modal */}
                {playingVideo && (
                    <div
                        className="fixed inset-0 bg-black/90 flex items-center justify-center p-5 z-50"
                        onClick={closePlayback}
                    >
                        <div className="relative w-full max-w-2xl" onClick={(e) => e.stopPropagation()}>
                            <button
                                onClick={closePlayback}
                                className="absolute -top-10 right-0 w-9 h-9 bg-gray-700 rounded-full text-lg"
                            >
                                ✕
                            </button>
                            <video
                                src={playingVideo.url}
                                controls
                                autoPlay
                                playsInline
                                className="w-full rounded-xl"
                            />
                        </div>
                    </div>
                )}

                {/* Toast */}
                {toast && (
                    <div
                        className={`fixed bottom-6 left-1/2 -translate-x-1/2 px-6 py-3 rounded-xl shadow-xl z-50 animate-slide-up
              ${toast.type === 'success' ? 'bg-gray-800 border-l-4 border-green-500' : ''}
              ${toast.type === 'error' ? 'bg-gray-800 border-l-4 border-red-500' : ''}
              ${toast.type === 'info' ? 'bg-gray-800 border-l-4 border-purple-500' : ''}
            `}
                    >
                        {toast.message}
                    </div>
                )}
            </div>
        </div>
    );
}

function StatusBadge({ status }: { status: string }) {
    const styles: Record<string, string> = {
        pending: 'bg-yellow-500/20 text-yellow-400',
        uploading: 'bg-purple-500/20 text-purple-400',
        uploaded: 'bg-green-500/20 text-green-400',
        failed: 'bg-red-500/20 text-red-400'
    };

    return (
        <span className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${styles[status] || ''}`}>
            {status}
        </span>
    );
}
