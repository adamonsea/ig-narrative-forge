import { assertEquals } from 'https://deno.land/std@0.192.0/testing/asserts.ts'
import { sniffImageType } from './styleReference.ts'

const bytes = (head: number[]) => Uint8Array.from([...head, ...new Array(16).fill(0)])

Deno.test('an example picture is accepted by what it really is, not by its claimed type', () => {
  assertEquals(sniffImageType(bytes([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg')
  assertEquals(sniffImageType(bytes([0x89, 0x50, 0x4e, 0x47])), 'image/png')
  assertEquals(sniffImageType(Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0, 0, 0, 0])), 'image/webp')
  assertEquals(sniffImageType(bytes([0x3c, 0x73, 0x76, 0x67])), null) // an SVG or HTML file
  assertEquals(sniffImageType(Uint8Array.from([0xff, 0xd8])), null)
})
