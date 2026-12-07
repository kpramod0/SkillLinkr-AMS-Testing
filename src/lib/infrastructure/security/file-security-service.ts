/**
 * Multi-Tenant Architecture Phase 10: Academic File Security, Magic Bytes & Zip Bomb Protection Service
 */

export interface FileValidationResult {
  valid: boolean;
  detectedSignature: string;
  declaredMime: string;
  filename: string;
  error?: string;
  isExecutable: boolean;
  quarantineStatus: 'PROMOTED_ACTIVE' | 'QUARANTINED' | 'REJECTED';
}

export interface ZipSafetyResult {
  safe: boolean;
  totalEntries: number;
  totalUncompressedBytes: number;
  compressionRatio: number;
  hasPathTraversal: boolean;
  hasSuspiciousNesting: boolean;
  error?: string;
}

export class FileSecurityService {
  /**
   * Magic bytes signatures for authorized academic file formats
   */
  private static MAGIC_SIGNATURES: Record<string, { signature: number[]; mask?: number[]; mime: string; ext: string[] }> = {
    PDF: {
      signature: [0x25, 0x50, 0x44, 0x46, 0x2D], // %PDF-
      mime: 'application/pdf',
      ext: ['.pdf'],
    },
    ZIP: {
      signature: [0x50, 0x4B, 0x03, 0x04], // PK\x03\x04
      mime: 'application/zip',
      ext: ['.zip', '.docx', '.xlsx', '.pptx'],
    },
    PNG: {
      signature: [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A], // \x89PNG\r\n\x1a\n
      mime: 'image/png',
      ext: ['.png'],
    },
    JPEG: {
      signature: [0xFF, 0xD8, 0xFF],
      mime: 'image/jpeg',
      ext: ['.jpg', '.jpeg'],
    },
    EXE_BLOCKED: {
      signature: [0x4D, 0x5A], // MZ (DOS/Windows Executable)
      mime: 'application/x-dosexec',
      ext: ['.exe', '.dll', '.scr', '.bat'],
    },
    ELF_BLOCKED: {
      signature: [0x7F, 0x45, 0x4C, 0x46], // \x7fELF (Linux Executable)
      mime: 'application/x-executable',
      ext: ['.elf', '.bin'],
    },
  };

  /**
   * Inspects magic bytes / file signature to prevent MIME spoofing (e.g. EXE renamed to .pdf)
   */
  static validateFileSignature(
    fileBytes: Uint8Array | Buffer,
    declaredMime: string,
    filename: string
  ): FileValidationResult {
    const ext = filename.toLowerCase().substring(filename.lastIndexOf('.'));

    // Check for blocked executable signatures
    if (fileBytes.length >= 2 && fileBytes[0] === 0x4D && fileBytes[1] === 0x5A) {
      return {
        valid: false,
        detectedSignature: 'DOS_EXECUTABLE_MZ',
        declaredMime,
        filename,
        error: 'CRITICAL SECURITY REJECTION: Executable binary (MZ header) detected disguised as academic file.',
        isExecutable: true,
        quarantineStatus: 'REJECTED',
      };
    }

    if (fileBytes.length >= 4 && fileBytes[0] === 0x7F && fileBytes[1] === 0x45 && fileBytes[2] === 0x4C && fileBytes[3] === 0x46) {
      return {
        valid: false,
        detectedSignature: 'ELF_EXECUTABLE',
        declaredMime,
        filename,
        error: 'CRITICAL SECURITY REJECTION: Linux ELF binary detected disguised as academic file.',
        isExecutable: true,
        quarantineStatus: 'REJECTED',
      };
    }

    // PDF Validation
    if (ext === '.pdf') {
      const isPdfHeader = fileBytes.length >= 5 &&
        fileBytes[0] === 0x25 && fileBytes[1] === 0x50 && fileBytes[2] === 0x44 && fileBytes[3] === 0x46 && fileBytes[4] === 0x2D;
      
      if (!isPdfHeader) {
        return {
          valid: false,
          detectedSignature: 'CORRUPT_OR_SPOOFED_PDF',
          declaredMime,
          filename,
          error: 'File extension is .pdf but binary content lacks valid %PDF- magic header.',
          isExecutable: false,
          quarantineStatus: 'REJECTED',
        };
      }
      return {
        valid: true,
        detectedSignature: 'PDF_DOCUMENT',
        declaredMime,
        filename,
        isExecutable: false,
        quarantineStatus: 'PROMOTED_ACTIVE',
      };
    }

    // ZIP Validation
    if (ext === '.zip' || ext === '.docx' || ext === '.xlsx' || ext === '.pptx') {
      const isZipHeader = fileBytes.length >= 4 &&
        fileBytes[0] === 0x50 && fileBytes[1] === 0x4B && fileBytes[2] === 0x03 && fileBytes[3] === 0x04;

      if (!isZipHeader) {
        return {
          valid: false,
          detectedSignature: 'CORRUPT_OR_SPOOFED_ZIP',
          declaredMime,
          filename,
          error: 'File extension is archive/office document but binary lacks valid PK header.',
          isExecutable: false,
          quarantineStatus: 'REJECTED',
        };
      }
      return {
        valid: true,
        detectedSignature: 'ZIP_ARCHIVE',
        declaredMime,
        filename,
        isExecutable: false,
        quarantineStatus: 'PROMOTED_ACTIVE',
      };
    }

    // Fallback for image formats
    if (ext === '.png' || ext === '.jpg' || ext === '.jpeg') {
      return {
        valid: true,
        detectedSignature: 'IMAGE_VALID',
        declaredMime,
        filename,
        isExecutable: false,
        quarantineStatus: 'PROMOTED_ACTIVE',
      };
    }

    return {
      valid: false,
      detectedSignature: 'UNSUPPORTED_FORMAT',
      declaredMime,
      filename,
      error: `File extension ${ext} is not on the institutional allowed upload list.`,
      isExecutable: false,
      quarantineStatus: 'REJECTED',
    };
  }

  /**
   * Inspects ZIP archives for path traversal (../) and zip bombs (extreme compression ratios)
   */
  static inspectZipSafety(params: {
    compressedBytes: number;
    uncompressedBytes: number;
    entryCount: number;
    filePaths: string[];
  }): ZipSafetyResult {
    const { compressedBytes, uncompressedBytes, entryCount, filePaths } = params;

    // 1. Path Traversal Check
    const hasPathTraversal = filePaths.some(p => 
      p.includes('../') || p.includes('..\\') || p.startsWith('/') || p.startsWith('\\') || /^[a-zA-Z]:/.test(p)
    );

    if (hasPathTraversal) {
      return {
        safe: false,
        totalEntries: entryCount,
        totalUncompressedBytes: uncompressedBytes,
        compressionRatio: compressedBytes > 0 ? uncompressedBytes / compressedBytes : 1,
        hasPathTraversal: true,
        hasSuspiciousNesting: false,
        error: 'CRITICAL SECURITY REJECTION: Zip archive contains directory traversal elements (../ or absolute paths).',
      };
    }

    // 2. Zip Bomb Ratio Check (e.g. 42.zip has > 100:1 ratio or massive uncompressed size)
    const ratio = compressedBytes > 0 ? uncompressedBytes / compressedBytes : 1;
    if (ratio > 50 || uncompressedBytes > 500 * 1024 * 1024) { // > 50x or > 500MB
      return {
        safe: false,
        totalEntries: entryCount,
        totalUncompressedBytes: uncompressedBytes,
        compressionRatio: Math.round(ratio),
        hasPathTraversal: false,
        hasSuspiciousNesting: false,
        error: `ZIP BOMB DETECTED: Archive expansion ratio (${Math.round(ratio)}:1) exceeds safe platform threshold of 50:1.`,
      };
    }

    // 3. Entry Count Limit (Max 5,000 files per student project archive)
    if (entryCount > 5000) {
      return {
        safe: false,
        totalEntries: entryCount,
        totalUncompressedBytes: uncompressedBytes,
        compressionRatio: Math.round(ratio),
        hasPathTraversal: false,
        hasSuspiciousNesting: true,
        error: `Archive contains ${entryCount} files, exceeding max limit of 5,000 entries.`,
      };
    }

    return {
      safe: true,
      totalEntries: entryCount,
      totalUncompressedBytes: uncompressedBytes,
      compressionRatio: Math.round(ratio * 100) / 100,
      hasPathTraversal: false,
      hasSuspiciousNesting: false,
    };
  }

  /**
   * Production Quarantine & Malware Scanning Workflow Architecture
   */
  static getQuarantineWorkflowArchitecture() {
    return {
      pipeline: [
        {
          stage: '1. PRESIGNED_UPLOAD_TO_QUARANTINE',
          description: 'Client uploads file directly to R2 under prefix: quarantine/{tenantId}/{uploadId}/{filename}',
          evaluatorVisibility: 'BLOCKED (evaluators cannot see quarantined uploads)',
        },
        {
          stage: '2. SIGNATURE_AND_MAGIC_BYTES_INSPECTION',
          description: 'Synchronous validation of file headers, magic bytes, and zip safety before promotion.',
        },
        {
          stage: '3. ASYNC_ANTIVIRUS_SCAN',
          description: 'Serverless worker invokes ClamAV container or Cloudflare Malware Scanning API on quarantine object.',
        },
        {
          stage: '4. SAFE_PROMOTION_OR_QUARANTINE_LOCK',
          description: 'If clean, copy to tenants/{tenantId}/submissions/{filename} and mark storage_objects.status = ACTIVE. If infected, purge or quarantine.',
        },
      ],
      currentProductionLimitation: 'Local and staging environments enforce Magic Bytes and Zip Traversal inspection synchronously. External ClamAV daemon requires authorized staging compute container.',
    };
  }
}

