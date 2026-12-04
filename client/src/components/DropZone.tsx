import { FileUp } from 'lucide-react';
import { useDropzone } from 'react-dropzone';

interface DropZoneProps {
  onFilesAdded: (files: File[]) => void;
  disabled?: boolean;
}

export function DropZone({ onFilesAdded, disabled }: DropZoneProps) {
  const { getRootProps, getInputProps, isDragActive, isDragReject } = useDropzone({
    accept: { 'application/pdf': ['.pdf'] },
    multiple: true,
    disabled,
    onDrop: (accepted) => {
      if (accepted.length > 0) {
        onFilesAdded(accepted);
      }
    },
  });

  return (
    <div
      {...getRootProps()}
      className={`group relative cursor-pointer border border-dashed p-8 transition-colors ${
        isDragReject
          ? 'border-[#B91C1C] bg-[#FEF2F2]'
          : isDragActive
          ? 'border-[#E04F26] bg-[#141413] text-[#F4F1EA]'
          : 'border-[#9C978B] bg-[#FAF8F4] hover:border-[#141413] hover:bg-[#EFECE4]'
      }`}
    >
      <input {...getInputProps()} />
      <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-start gap-4">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center border transition-colors ${
              isDragActive
                ? 'border-[#E04F26] bg-[#E04F26] text-white'
                : 'border-[#141413] bg-white text-[#141413] group-hover:bg-[#141413] group-hover:text-[#F4F1EA]'
            }`}
          >
            <FileUp className="h-5 w-5" strokeWidth={1.75} />
          </div>
          <div>
            <div className="text-[15px] font-semibold tracking-tight">
              {isDragActive
                ? 'Release to queue PDF documents'
                : 'Drop PDF documents here, or click to browse'}
            </div>
            <p
              className={`mt-1 font-mono-tabular text-[11.5px] ${
                isDragActive ? 'text-[#C7C2B8]' : 'text-[#5E5B54]'
              }`}
            >
              Batch queue up to 10 PDFs · Max 50 MB/file · Auto-purged in 20 min
            </p>
          </div>
        </div>

        <span
          className={`shrink-0 border px-3 py-1.5 font-mono-tabular text-[11px] font-medium uppercase tracking-wider ${
            isDragActive
              ? 'border-[#F4F1EA] text-[#F4F1EA]'
              : 'border-[#141413] bg-white text-[#141413] group-hover:bg-[#E04F26] group-hover:border-[#E04F26] group-hover:text-white'
          }`}
        >
          Select .PDF
        </span>
      </div>
    </div>
  );
}
