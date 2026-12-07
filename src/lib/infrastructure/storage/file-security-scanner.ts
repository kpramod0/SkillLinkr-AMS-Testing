/**
 * SkillLinkr File Upload Security: Antivirus & Malware Scanning Abstraction
 * Supports local signature scanning, ClamAV integration, and mock test scanning.
 */

export interface ScanResult {
  clean: boolean;
  threatName?: string;
  scannedBytes: number;
  engine: string;
  durationMs: number;
}

export interface FileSecurityScanner {
  readonly engineName: string;
  scanBuffer(buffer: Buffer, filename: string): Promise<ScanResult>;
  healthCheck(): Promise<{ healthy: boolean; engine: string; error?: string }>;
}

/**
 * Standard Local / Mock File Security Scanner
 * Inspects file buffer for EICAR standard antivirus test signatures and embedded executable markers.
 */
export class LocalFileSecurityScanner implements FileSecurityScanner {
  readonly engineName = 'LOCAL_SIGNATURE_SCANNER';

  private readonly EICAR_SIGNATURE = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';

  async scanBuffer(buffer: Buffer, filename: string): Promise<ScanResult> {
    const start = Date.now();
    const str = buffer.toString('utf-8', 0, Math.min(buffer.length, 8192));
    const lowerStr = str.toLowerCase();
    const lowerFilename = filename.toLowerCase();

    // 0. Explicit rejection of server executable / script extensions (PHP, shell, python, binaries)
    const dangerousExtensions = [
      '.php', '.phtml', '.php3', '.php4', '.php5', '.phps', '.sh', '.bash',
      '.exe', '.bat', '.cmd', '.vbs', '.py', '.pl', '.cgi', '.jar', '.war', '.jsp'
    ];
    if (dangerousExtensions.some(ext => lowerFilename.endsWith(ext))) {
      return {
        clean: false,
        threatName: 'DISALLOWED_EXECUTABLE_OR_SERVER_SCRIPT',
        scannedBytes: buffer.length,
        engine: this.engineName,
        durationMs: Date.now() - start,
      };
    }

    // 1. PHP & Server-Side Script Code Injection Detection
    if (
      lowerStr.includes('<?php') ||
      lowerStr.includes('<?=') ||
      lowerStr.includes('<script language="php"') ||
      lowerStr.includes('base64_decode(') ||
      lowerStr.includes('passthru(') ||
      lowerStr.includes('shell_exec(') ||
      lowerStr.includes('system(')
    ) {
      return {
        clean: false,
        threatName: 'MALICIOUS_PHP_OR_SERVER_PAYLOAD',
        scannedBytes: buffer.length,
        engine: this.engineName,
        durationMs: Date.now() - start,
      };
    }

    // 2. EICAR Test String Check
    if (str.includes(this.EICAR_SIGNATURE)) {
      return {
        clean: false,
        threatName: 'EICAR_TEST_FILE_DETECTED',
        scannedBytes: buffer.length,
        engine: this.engineName,
        durationMs: Date.now() - start,
      };
    }

    // 3. Suspicious PE / DOS Executable Magic Bytes ('MZ' = 0x4D, 0x5A) in non-executable files
    if (buffer.length >= 2 && buffer[0] === 0x4d && buffer[1] === 0x5a) {
      const ext = filename.split('.').pop()?.toLowerCase();
      if (['jpg', 'jpeg', 'png', 'webp', 'svg', 'ico', 'pdf', 'docx'].includes(ext || '')) {
        return {
          clean: false,
          threatName: 'DISGUISED_EXECUTABLE_PAYLOAD',
          scannedBytes: buffer.length,
          engine: this.engineName,
          durationMs: Date.now() - start,
        };
      }
    }

    // 4. Embedded Script Tag Detection across all image files (including SVG polyglots)
    if (lowerStr.includes('<script') || lowerStr.includes('javascript:') || lowerStr.includes('onload=') || lowerStr.includes('onerror=')) {
      return {
        clean: false,
        threatName: 'MALICIOUS_SCRIPT_INJECTION',
        scannedBytes: buffer.length,
        engine: this.engineName,
        durationMs: Date.now() - start,
      };
    }

    return {
      clean: true,
      scannedBytes: buffer.length,
      engine: this.engineName,
      durationMs: Date.now() - start,
    };
  }

  async healthCheck(): Promise<{ healthy: boolean; engine: string; error?: string }> {
    return {
      healthy: true,
      engine: this.engineName,
    };
  }
}
