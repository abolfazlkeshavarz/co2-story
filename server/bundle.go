package main

import (
	"archive/tar"
	"compress/gzip"
	"errors"
	"fmt"
	"io"
	"os"
	"path"
	"path/filepath"
	"strings"
)

// Limits protect the server from a hostile or corrupt archive ("zip bomb").
const (
	maxFiles     = 5000
	maxTotalSize = 300 << 20 // 300 MiB uncompressed
	maxFileSize  = 100 << 20
)

var errBundle = errors.New("invalid bundle")

func bundleErr(format string, a ...any) error {
	return fmt.Errorf("%w: %s", errBundle, fmt.Sprintf(format, a...))
}

// extractTarGz unpacks a gzip-compressed tar into dest.
//
// Only regular files and directories are accepted. Absolute paths, ".."
// segments, symlinks, hard links and device nodes are rejected outright rather
// than skipped, so a bundle either unpacks exactly as built or not at all.
func extractTarGz(src io.Reader, dest string) error {
	gz, err := gzip.NewReader(src)
	if err != nil {
		return bundleErr("not a gzip file")
	}
	defer gz.Close()
	tr := tar.NewReader(gz)

	var files int
	var total int64
	for {
		hdr, err := tr.Next()
		if err == io.EOF {
			break
		}
		if err != nil {
			return bundleErr("unreadable tar stream")
		}

		name := path.Clean(strings.TrimPrefix(hdr.Name, "./"))
		if name == "." {
			continue
		}
		if path.IsAbs(name) || name == ".." || strings.HasPrefix(name, "../") || strings.Contains(name, "\\") {
			return bundleErr("unsafe path %q", hdr.Name)
		}
		target := filepath.Join(dest, filepath.FromSlash(name))
		if rel, err := filepath.Rel(dest, target); err != nil || strings.HasPrefix(rel, "..") {
			return bundleErr("unsafe path %q", hdr.Name)
		}

		switch hdr.Typeflag {
		case tar.TypeDir:
			if err := os.MkdirAll(target, 0o755); err != nil {
				return err
			}
		case tar.TypeReg:
			files++
			if files > maxFiles {
				return bundleErr("more than %d files", maxFiles)
			}
			if hdr.Size > maxFileSize {
				return bundleErr("%q is larger than %d MiB", hdr.Name, maxFileSize>>20)
			}
			total += hdr.Size
			if total > maxTotalSize {
				return bundleErr("uncompressed size exceeds %d MiB", maxTotalSize>>20)
			}
			if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
				return err
			}
			out, err := os.OpenFile(target, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o644)
			if err != nil {
				return bundleErr("duplicate or unwritable entry %q", hdr.Name)
			}
			// LimitReader guards against headers that understate the real size.
			n, err := io.Copy(out, io.LimitReader(tr, hdr.Size+1))
			cerr := out.Close()
			if err != nil {
				return err
			}
			if cerr != nil {
				return cerr
			}
			if n != hdr.Size {
				return bundleErr("size mismatch in %q", hdr.Name)
			}
		case tar.TypeXGlobalHeader:
			// metadata added by `git archive`; harmless
		default:
			return bundleErr("%q is a link or special file, which is not allowed", hdr.Name)
		}
	}

	if _, err := os.Stat(filepath.Join(dest, "index.html")); err != nil {
		return bundleErr("index.html is missing at the root of the archive")
	}
	return nil
}
