import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { File as ExpoFile } from 'expo-file-system';
import { Platform } from 'react-native';

const imageCompressionSteps = [
  { edge: 1600, quality: 0.7 },
  { edge: 1600, quality: 0.6 },
  { edge: 1600, quality: 0.5 },
  { edge: 1280, quality: 0.5 },
  { edge: 1024, quality: 0.5 },
  { edge: 800, quality: 0.42 },
  { edge: 640, quality: 0.35 },
] as const;

export type CompressedChatPhoto = {
  uri: string;
  name: string;
  mime: 'image/jpeg';
  sizeBytes: number;
  width: number;
  height: number;
  compressionStage: number;
};

async function getImageSize(uri: string): Promise<number> {
  if (Platform.OS === 'web') {
    return (await (await fetch(uri)).blob()).size;
  }
  const size = new ExpoFile(uri).size;
  if (size === null || !Number.isFinite(size)) {
    throw new Error('The compressed photo size could not be checked.');
  }
  return size;
}

export function releaseCompressedChatPhoto(uri: string) {
  try {
    if (Platform.OS === 'web') {
      if (uri.startsWith('blob:')) URL.revokeObjectURL(uri);
    } else {
      new ExpoFile(uri).delete();
    }
  } catch {
    // The platform may already have cleaned up a temporary image.
  }
}

export async function compressChatPhoto(input: {
  uri: string;
  name: string;
  width?: number;
  height?: number;
  maxBytes: number;
  startAt?: number;
}): Promise<CompressedChatPhoto> {
  const safeMaxBytes = Math.max(1, Math.floor(input.maxBytes));
  const originalWidth = input.width && input.width > 0 ? input.width : undefined;
  const originalHeight = input.height && input.height > 0 ? input.height : undefined;
  const basename = input.name.replace(/\.[^.]*$/, '') || 'photo';

  for (
    let stage = Math.max(0, input.startAt ?? 0);
    stage < imageCompressionSteps.length;
    stage += 1
  ) {
    const step = imageCompressionSteps[stage];
    let image = ImageManipulator.manipulate(input.uri, {
      maxWidth: step.edge,
      maxHeight: step.edge,
    });
    if (originalWidth && originalHeight && Math.max(originalWidth, originalHeight) > step.edge) {
      image = image.resize(
        originalWidth >= originalHeight
          ? { width: step.edge }
          : { height: step.edge },
      );
    }

    const rendered = await image.renderAsync();
    const output = await rendered.saveAsync({
      format: SaveFormat.JPEG,
      compress: step.quality,
    });
    let sizeBytes: number;
    try {
      sizeBytes = await getImageSize(output.uri);
    } catch (error) {
      releaseCompressedChatPhoto(output.uri);
      throw error;
    }

    if (sizeBytes <= safeMaxBytes) {
      return {
        uri: output.uri,
        name: `${basename}.jpg`,
        mime: 'image/jpeg',
        sizeBytes,
        width: output.width,
        height: output.height,
        compressionStage: stage,
      };
    }

    releaseCompressedChatPhoto(output.uri);
  }

  throw new Error(
    `This photo is still larger than ${Math.ceil(safeMaxBytes / (1024 * 1024))} MiB after compression. Choose another photo.`,
  );
}
