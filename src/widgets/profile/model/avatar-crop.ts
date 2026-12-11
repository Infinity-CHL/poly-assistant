export class AvatarInputError extends Error {
  readonly key: 'avatarFileSize' | 'avatarFileType' | 'avatarFileDimensions'

  constructor(key: 'avatarFileSize' | 'avatarFileType' | 'avatarFileDimensions') {
    super(key)
    this.key = key
  }
}

const maxInputSize = 10 * 1024 * 1024
export const avatarOutputSize = 384

export async function validateAvatar(file: Blob) {
  if (!file.size || file.size > maxInputSize)
    throw new AvatarInputError('avatarFileSize')
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const startsWith = (signature: number[], offset = 0) =>
    signature.every((byte, index) => bytes[index + offset] === byte)
  const type = startsWith([255, 216, 255])
    ? 'image/jpeg'
    : startsWith([137, 80, 78, 71, 13, 10, 26, 10])
      ? 'image/png'
      : startsWith([82, 73, 70, 70]) && startsWith([87, 69, 66, 80], 8)
        ? 'image/webp'
        : ''
  if (!type || (file.type && file.type !== type))
    throw new AvatarInputError('avatarFileType')
}

export type Crop = { zoom: number; x: number; y: number }
export const initialCrop: Crop = { zoom: 1, x: 0.5, y: 0.5 }

export function cropSquare(width: number, height: number, crop: Crop) {
  const size = Math.min(width, height) / crop.zoom
  const clamp = (point: number, edge: number) =>
    Math.min(edge - size, Math.max(0, point * edge - size / 2))
  return { size, x: clamp(crop.x, width), y: clamp(crop.y, height) }
}

export function validAvatarDimensions(width: number, height: number) {
  return (
    Number.isInteger(width) &&
    Number.isInteger(height) &&
    width > 0 &&
    height > 0 &&
    width <= 16_384 &&
    height <= 16_384 &&
    width * height <= 64_000_000
  )
}

export function compressAvatar(image: HTMLImageElement, crop: Crop) {
  if (!validAvatarDimensions(image.naturalWidth, image.naturalHeight))
    throw new AvatarInputError('avatarFileDimensions')
  const square = cropSquare(image.naturalWidth, image.naturalHeight, crop)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = avatarOutputSize
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Не удалось подготовить фотографию.')
  context.fillStyle = '#fff'
  context.fillRect(0, 0, avatarOutputSize, avatarOutputSize)
  context.drawImage(
    image,
    square.x,
    square.y,
    square.size,
    square.size,
    0,
    0,
    avatarOutputSize,
    avatarOutputSize,
  )
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob?.type === 'image/jpeg' && blob.size > 0 && blob.size <= 524288)
          resolve(blob)
        else reject(new Error('Не удалось сжать фотографию.'))
      },
      'image/jpeg',
      0.86,
    )
  })
}
