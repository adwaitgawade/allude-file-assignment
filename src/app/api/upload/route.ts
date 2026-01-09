import { NextRequest, NextResponse } from 'next/server';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { randomUUID } from 'crypto';

const s3Client = new S3Client({
    region: process.env.AWS_REGION || 'ap-south-1',
    credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!
    }
});

const BUCKET_NAME = process.env.S3_BUCKET_NAME;

export async function POST(request: NextRequest) {
    try {
        const formData = await request.formData();
        const file = formData.get('video') as File | null;

        if (!file) {
            return NextResponse.json(
                { success: false, message: 'No video file provided' },
                { status: 400 }
            );
        }

        if (!BUCKET_NAME) {
            return NextResponse.json(
                { success: false, message: 'S3 bucket not configured' },
                { status: 500 }
            );
        }

        // Convert File to Buffer
        const bytes = await file.arrayBuffer();
        const buffer = Buffer.from(bytes);

        // Generate unique filename
        const extension = file.type.includes('mp4') ? 'mp4' : 'webm';
        const fileName = `videos/${Date.now()}-${randomUUID()}.${extension}`;

        console.log(`Uploading: ${fileName} (${(buffer.length / 1024 / 1024).toFixed(2)} MB)`);

        // Upload to S3
        const command = new PutObjectCommand({
            Bucket: BUCKET_NAME,
            Key: fileName,
            Body: buffer,
            ContentType: file.type
        });

        await s3Client.send(command);

        const s3Url = `https://${BUCKET_NAME}.s3.${process.env.AWS_REGION || 'ap-south-1'}.amazonaws.com/${fileName}`;

        console.log(`Upload complete: ${fileName}`);

        return NextResponse.json({
            success: true,
            message: 'Video uploaded successfully',
            data: {
                key: fileName,
                url: s3Url,
                bucket: BUCKET_NAME,
                size: buffer.length,
                uploadedAt: new Date().toISOString()
            }
        });

    } catch (error) {
        console.error('Upload error:', error);

        return NextResponse.json(
            {
                success: false,
                message: error instanceof Error ? error.message : 'Upload failed'
            },
            { status: 500 }
        );
    }
}

export async function GET() {
    return NextResponse.json({
        status: 'ok',
        bucket: BUCKET_NAME ? 'configured' : 'missing',
        region: process.env.AWS_REGION || 'ap-south-1'
    });
}
