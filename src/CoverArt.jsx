import { useEffect, useId, useState } from 'react'
import { PixelPicker } from './FontPicker.jsx'
import { PixelBook } from './icons.jsx'

export const COVER_TONES = [
  { id: 'pink', label: 'Pink', swatch: '#e8acc4' },
  { id: 'berry', label: 'Berry', swatch: '#e08aaa' },
  { id: 'rosewood', label: 'Rosewood', swatch: '#d49ba6' },
  { id: 'red', label: 'Red', swatch: '#d95b6a' },
  { id: 'orange', label: 'Orange', swatch: '#f09a56' },
  { id: 'peach', label: 'Peach', swatch: '#f5bfa3' },
  { id: 'cream', label: 'Cream', swatch: '#f3c98a' },
  { id: 'yellow', label: 'Yellow', swatch: '#f2d45c' },
  { id: 'butter', label: 'Butter', swatch: '#f6e59d' },
  { id: 'sage', label: 'Sage', swatch: '#b8cfb4' },
  { id: 'green', label: 'Green', swatch: '#6eb884' },
  { id: 'mint', label: 'Mint', swatch: '#96dcc0' },
  { id: 'sky', label: 'Sky', swatch: '#9ccbf4' },
  { id: 'blue', label: 'Blue', swatch: '#6c9be0' },
  { id: 'periwinkle', label: 'Periwinkle', swatch: '#ced4f2' },
  { id: 'purple', label: 'Purple', swatch: '#c9a6e2' },
  { id: 'tan', label: 'Tan', swatch: '#d9bd96' },
  { id: 'brown', label: 'Brown', swatch: '#9c6f52' },
  { id: 'white', label: 'White', swatch: '#f4f2f6' },
  { id: 'charcoal', label: 'Slate', swatch: '#9ba0b2' },
  { id: 'black', label: 'Black', swatch: '#2e2a35' },
]

export const COVER_FRAMES = [
  { id: 'classic', label: 'Classic' },
  { id: 'rimless', label: 'Full Bleed' },
  { id: 'mat', label: 'Pastel Mat' },
  { id: 'lace', label: 'Dotted Lace' },
  { id: 'pixel', label: 'Pixel Frame' },
  { id: 'scroll', label: 'Scroll' },
  { id: 'gilded', label: 'Gilded Vintage' },
  { id: 'baroque', label: 'Ornate Filigree' },
  { id: 'heirloom', label: 'Heirloom Cameo' },
  { id: 'ribbon', label: 'Storybook Crest' },
]

export function coverFrameClass(frame = 'classic') {
  const valid = COVER_FRAMES.some((item) => item.id === frame) ? frame : 'classic'
  return valid === 'classic' ? '' : ` cover-frame-${valid}`
}

/**
 * Resize large local images gently so uploaded covers fit comfortably in localStorage.
 */
function readCoverImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Could not read that image file.'))
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : ''
      if (!dataUrl) {
        reject(new Error('Empty image file.'))
        return
      }

      const img = new Image()
      img.onerror = () => resolve(dataUrl)
      img.onload = () => {
        const maxW = 320
        const maxH = 440
        const scale = Math.min(1, maxW / img.width, maxH / img.height)
        if (scale >= 1) {
          resolve(dataUrl)
          return
        }
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(img.width * scale))
        canvas.height = Math.max(1, Math.round(img.height * scale))
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          resolve(dataUrl)
          return
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        resolve(canvas.toDataURL('image/jpeg', 0.85))
      }
      img.src = dataUrl
    }
    reader.readAsDataURL(file)
  })
}

export function CoverArt({ tone = 'pink', coverImage = '', title = 'Book' }) {
  const [failedSrc, setFailedSrc] = useState('')

  useEffect(() => {
    if (failedSrc && failedSrc !== coverImage) {
      setFailedSrc('')
    }
  }, [coverImage, failedSrc])

  if (coverImage && failedSrc !== coverImage) {
    return (
      <img
        className="uploaded-cover"
        src={coverImage}
        alt={`${title} cover`}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailedSrc(coverImage)}
      />
    )
  }
  return <PixelBook tone={tone} />
}

export function CoverPicker({
  tone = 'pink',
  coverImage = '',
  frame = 'classic',
  onToneChange,
  onImageChange,
  onFrameChange,
}) {
  const inputId = useId()
  const [uploadError, setUploadError] = useState('')
  const normalizedTone = tone === 'lilac' ? 'purple' : tone
  const activeFrame = COVER_FRAMES.some((item) => item.id === frame) ? frame : 'classic'

  async function handleFileSelect(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    if (!file.type.startsWith('image/')) {
      setUploadError('Please pick an image file (PNG, JPG, GIF, or WebP).')
      return
    }

    try {
      setUploadError('')
      const result = await readCoverImage(file)
      onImageChange(result)
    } catch (error) {
      setUploadError(error.message || 'Could not load image.')
    }
  }

  return (
    <div className="cover-picker">
      <div className="cover-picker-row">
        <div className={`cover-slot cover-picker-preview${coverFrameClass(activeFrame)}`}>
          <CoverArt tone={normalizedTone} coverImage={coverImage} title="Selected" />
        </div>

        <div className="cover-picker-controls">
          <div className="cover-picker-selects">
            <div className="cover-color-group">
              <span className="muted">Default Cover Color</span>
              <PixelPicker
                options={COVER_TONES}
                value={coverImage ? '' : normalizedTone}
                placeholder={coverImage ? 'Custom Image' : undefined}
                ariaLabel="Default cover color"
                onChange={(nextTone) => {
                  onToneChange(nextTone)
                  if (coverImage) onImageChange('')
                }}
              />
            </div>

            {onFrameChange && (
              <div className="cover-color-group">
                <span className="muted">Cover Frame</span>
                <PixelPicker
                  options={COVER_FRAMES}
                  value={activeFrame}
                  ariaLabel="Cover frame"
                  onChange={onFrameChange}
                />
              </div>
            )}
          </div>

          <div className="cover-upload-group">
            <label htmlFor={inputId} className="pixel-btn mini-btn upload-btn">
              Upload Cover Image
            </label>
            <input
              id={inputId}
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={handleFileSelect}
            />
            {coverImage && (
              <button
                type="button"
                className="pixel-btn mini-btn"
                onClick={() => onImageChange('')}
              >
                Use Pixel Cover
              </button>
            )}
          </div>
          {uploadError && <p className="upload-error">{uploadError}</p>}
        </div>
      </div>
    </div>
  )
}
