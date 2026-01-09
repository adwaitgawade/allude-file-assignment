'use client';

import { useState, useCallback, useEffect } from 'react';

interface VideoRecord {
    id: number;
    blob: Blob;
    mimeType: string;
    size: number;
    timestamp: number;
    status: 'pending' | 'uploading' | 'uploaded' | 'failed';
    name?: string;
    s3Url?: string;
}

interface UseIndexedDBReturn {
    videos: VideoRecord[];
    saveVideo: (blob: Blob, name?: string) => Promise<number>;
    getVideo: (id: number) => Promise<VideoRecord | null>;
    updateStatus: (id: number, status: VideoRecord['status'], s3Url?: string) => Promise<void>;
    deleteVideo: (id: number) => Promise<void>;
    refreshVideos: () => Promise<void>;
    isLoading: boolean;
    error: string | null;
}

const DB_NAME = 'VideoRecorderDB';
const DB_VERSION = 1;
const STORE_NAME = 'videos';

let dbInstance: IDBDatabase | null = null;

async function initDB(): Promise<IDBDatabase> {
    if (dbInstance) return dbInstance;

    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onerror = () => reject(request.error);

        request.onsuccess = () => {
            dbInstance = request.result;
            resolve(dbInstance);
        };

        request.onupgradeneeded = (event) => {
            const db = (event.target as IDBOpenDBRequest).result;

            if (!db.objectStoreNames.contains(STORE_NAME)) {
                const store = db.createObjectStore(STORE_NAME, {
                    keyPath: 'id',
                    autoIncrement: true
                });
                store.createIndex('timestamp', 'timestamp', { unique: false });
                store.createIndex('status', 'status', { unique: false });
            }
        };
    });
}

export function useIndexedDB(): UseIndexedDBReturn {
    const [videos, setVideos] = useState<VideoRecord[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    // Reset stale "uploading" statuses to "pending" (handles page refresh during upload)
    const resetStaleUploads = useCallback(async (): Promise<void> => {
        try {
            const db = await initDB();

            return new Promise((resolve, reject) => {
                const transaction = db.transaction([STORE_NAME], 'readwrite');
                const store = transaction.objectStore(STORE_NAME);
                const request = store.getAll();

                request.onsuccess = () => {
                    const staleVideos = request.result.filter(
                        (v: VideoRecord) => v.status === 'uploading'
                    );

                    if (staleVideos.length === 0) {
                        resolve();
                        return;
                    }

                    // Reset each stale video to "pending"
                    let completed = 0;
                    staleVideos.forEach((video: VideoRecord) => {
                        video.status = 'pending';
                        const putRequest = store.put(video);
                        putRequest.onsuccess = () => {
                            completed++;
                            if (completed === staleVideos.length) {
                                console.log(`Reset ${staleVideos.length} stale upload(s) to pending`);
                                resolve();
                            }
                        };
                        putRequest.onerror = () => reject(putRequest.error);
                    });
                };

                request.onerror = () => reject(request.error);
            });
        } catch (err) {
            console.error('Failed to reset stale uploads:', err);
        }
    }, []);

    const refreshVideos = useCallback(async () => {
        try {
            const db = await initDB();

            return new Promise<void>((resolve, reject) => {
                const transaction = db.transaction([STORE_NAME], 'readonly');
                const store = transaction.objectStore(STORE_NAME);
                const request = store.getAll();

                request.onsuccess = () => {
                    const sorted = request.result.sort(
                        (a: VideoRecord, b: VideoRecord) => b.timestamp - a.timestamp
                    );
                    setVideos(sorted);
                    setIsLoading(false);
                    resolve();
                };

                request.onerror = () => {
                    setError('Failed to load videos');
                    reject(request.error);
                };
            });
        } catch (err) {
            setError('Database initialization failed');
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        const init = async () => {
            await resetStaleUploads();
            await refreshVideos();
        };
        init();
    }, [resetStaleUploads, refreshVideos]);

    const saveVideo = useCallback(async (blob: Blob, name?: string): Promise<number> => {
        const db = await initDB();

        return new Promise((resolve, reject) => {
            const transaction = db.transaction([STORE_NAME], 'readwrite');
            const store = transaction.objectStore(STORE_NAME);

            const record: Omit<VideoRecord, 'id'> = {
                blob,
                mimeType: blob.type,
                size: blob.size,
                timestamp: Date.now(),
                status: 'pending',
                name: name || `Recording ${new Date().toLocaleString()}`
            };

            const request = store.add(record);

            request.onsuccess = () => {
                refreshVideos();
                resolve(request.result as number);
            };

            request.onerror = () => reject(request.error);
        });
    }, [refreshVideos]);

    const getVideo = useCallback(async (id: number): Promise<VideoRecord | null> => {
        const db = await initDB();

        return new Promise((resolve, reject) => {
            const transaction = db.transaction([STORE_NAME], 'readonly');
            const store = transaction.objectStore(STORE_NAME);
            const request = store.get(id);

            request.onsuccess = () => resolve(request.result || null);
            request.onerror = () => reject(request.error);
        });
    }, []);

    const updateStatus = useCallback(async (
        id: number,
        status: VideoRecord['status'],
        s3Url?: string
    ): Promise<void> => {
        const db = await initDB();

        return new Promise((resolve, reject) => {
            const transaction = db.transaction([STORE_NAME], 'readwrite');
            const store = transaction.objectStore(STORE_NAME);
            const getRequest = store.get(id);

            getRequest.onsuccess = () => {
                const video = getRequest.result;
                if (!video) {
                    reject(new Error('Video not found'));
                    return;
                }

                video.status = status;
                if (s3Url) video.s3Url = s3Url;

                const putRequest = store.put(video);
                putRequest.onsuccess = () => {
                    refreshVideos();
                    resolve();
                };
                putRequest.onerror = () => reject(putRequest.error);
            };

            getRequest.onerror = () => reject(getRequest.error);
        });
    }, [refreshVideos]);

    const deleteVideo = useCallback(async (id: number): Promise<void> => {
        const db = await initDB();

        return new Promise((resolve, reject) => {
            const transaction = db.transaction([STORE_NAME], 'readwrite');
            const store = transaction.objectStore(STORE_NAME);
            const request = store.delete(id);

            request.onsuccess = () => {
                refreshVideos();
                resolve();
            };
            request.onerror = () => reject(request.error);
        });
    }, [refreshVideos]);

    return {
        videos,
        saveVideo,
        getVideo,
        updateStatus,
        deleteVideo,
        refreshVideos,
        isLoading,
        error
    };
}
