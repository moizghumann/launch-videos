// Prints the share of each image taken up by its largest face, one line per image.
import AppKit
import Vision

for path in CommandLine.arguments.dropFirst() {
  var largest = 0.0
  if let image = NSImage(contentsOfFile: path)?.cgImage(forProposedRect: nil, context: nil, hints: nil) {
    let request = VNDetectFaceRectanglesRequest()
    try? VNImageRequestHandler(cgImage: image).perform([request])
    largest = (request.results ?? []).map { Double($0.boundingBox.width * $0.boundingBox.height) }.max() ?? 0
  }
  print(String(format: "%.4f", largest))
}
