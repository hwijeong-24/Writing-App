import { X } from 'lucide-react';

interface TapedPhotosProps {
  photos: string[];
  editable?: boolean;
  deviceOnly?: boolean;
  onRemove?: (index: number) => void;
}

export function TapedPhotos({
  photos,
  editable = false,
  deviceOnly = false,
  onRemove,
}: TapedPhotosProps) {
  if (!photos || photos.length === 0) return null;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap gap-4 pt-2">
        {photos.map((src, idx) => (
          <figure
            key={`${idx}-${src.slice(0, 32)}`}
            className="relative bg-white border border-[#D1D5DB] rounded-xl p-2 pb-2.5 shadow-sm max-w-[210px] w-full sm:w-auto"
          >
            {/* Masking-tape strip */}
            <span
              aria-hidden="true"
              className="diary-tape absolute -top-2.5 left-1/2 -translate-x-1/2 w-14 h-4 rounded-sm"
            />

            <img
              src={src}
              alt={`Diary photo ${idx + 1}`}
              className="w-full sm:w-[190px] h-[140px] object-cover rounded-lg bg-[#F9FAFB]"
            />

            {editable && onRemove && (
              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => onRemove(idx)}
                  aria-label={`Remove photo ${idx + 1}`}
                  className="min-h-[36px] px-3 py-1 rounded-lg bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] text-[#991B1B] text-[1rem] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                  <span>Remove</span>
                </button>
              </div>
            )}
          </figure>
        ))}
      </div>

      {deviceOnly && (
        <p className="text-[1rem] font-semibold text-[#4B5563]">
          Photos are kept on this device only.
        </p>
      )}
    </div>
  );
}
