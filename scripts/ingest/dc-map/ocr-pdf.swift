// scripts/ingest/dc-map/ocr-pdf.swift
//
// Reads the text of scanned PDF pages with macOS's built-in Vision text
// recognizer, so no OCR package is installed. Prints a JSON array with one
// string per page. Used by landmarc-text.js for pages that have no text
// layer (signed copy testes are scans).
//
//   swiftc -O -o <bin> scripts/ingest/dc-map/ocr-pdf.swift
//   <bin> file.pdf [page indexes, 0-based; default all]

import Foundation
import PDFKit
import Vision

let args = CommandLine.arguments
guard args.count >= 2, let doc = PDFDocument(url: URL(fileURLWithPath: args[1])) else {
  FileHandle.standardError.write("usage: ocr-pdf file.pdf [page ...]\n".data(using: .utf8)!)
  exit(2)
}
let wanted = args.count > 2 ? Set(args[2...].compactMap { Int($0) }) : nil

func recognize(_ page: PDFPage) -> String {
  // About 300 dpi: PDF points are 1/72 inch.
  let scale: CGFloat = 300.0 / 72.0
  let box = page.bounds(for: .mediaBox)
  let size = CGSize(width: box.width * scale, height: box.height * scale)
  let image = page.thumbnail(of: size, for: .mediaBox)
  guard let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else { return "" }
  let request = VNRecognizeTextRequest()
  request.recognitionLevel = .accurate
  request.usesLanguageCorrection = true
  try? VNImageRequestHandler(cgImage: cg, options: [:]).perform([request])
  // Top to bottom, then left to right.
  let lines = (request.results ?? []).sorted {
    abs($0.boundingBox.midY - $1.boundingBox.midY) > 0.008 ? $0.boundingBox.midY > $1.boundingBox.midY : $0.boundingBox.minX < $1.boundingBox.minX
  }
  return lines.compactMap { $0.topCandidates(1).first?.string }.joined(separator: "\n")
}

var pages: [String?] = []
for i in 0..<doc.pageCount {
  if let w = wanted, !w.contains(i) { pages.append(nil); continue }
  pages.append(doc.page(at: i).map(recognize) ?? "")
}
let data = try JSONSerialization.data(withJSONObject: pages.map { $0 as Any? ?? NSNull() })
FileHandle.standardOutput.write(data)
