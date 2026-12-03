// access: public — reader-facing or public data only; never returns a private feed's content.
import { serve } from "https://deno.land/std@0.192.0/http/server.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const url = new URL(req.url);
    const title = xmlEscape(url.searchParams.get('title') || 'Curated News');
    const subtitle = xmlEscape(url.searchParams.get('subtitle') || '');
    const theme = url.searchParams.get('theme') === 'dark' ? 'dark' : 'light';
    const topicName = xmlEscape(url.searchParams.get('topic_name') || (url.searchParams.get('subtitle') || ''));
    const logoUrl = sanitizeImageUrl(url.searchParams.get('logo_url'));
    const primaryColor = sanitizeColor(url.searchParams.get('primary_color'), 'rgb(59,130,246)');
    const secondaryColor = sanitizeColor(url.searchParams.get('secondary_color'), 'rgb(147,51,234)');

    // Generate SVG-based OG image with topic branding
    const svg = `
      <svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" style="stop-color:${primaryColor};stop-opacity:1" />
            <stop offset="100%" style="stop-color:${secondaryColor};stop-opacity:1" />
          </linearGradient>
        </defs>
        
        <!-- Background -->
        <rect width="1200" height="630" fill="${theme === 'dark' ? '#1a1a1a' : '#ffffff'}"/>
        
        <!-- Gradient accent bar -->
        <rect width="1200" height="8" fill="url(#grad)"/>
        
        <!-- Content container -->
        <g>
          ${logoUrl ? `
          <!-- Topic Logo -->
          <image x="60" y="40" width="80" height="80" href="${logoUrl}" preserveAspectRatio="xMidYMid meet"/>
          ` : ''}
          
          <!-- Subtitle -->
          ${subtitle ? `
          <text x="${logoUrl ? '160' : '60'}" y="${logoUrl ? '85' : '80'}" font-family="system-ui, -apple-system, sans-serif" font-size="32" font-weight="600" fill="${theme === 'dark' ? '#9ca3af' : '#6b7280'}">
            ${subtitle.substring(0, 50)}
          </text>
          ` : ''}
          
          <!-- Main title -->
          <text x="60" y="${logoUrl ? '200' : (subtitle ? '180' : '140')}" font-family="system-ui, -apple-system, sans-serif" font-size="56" font-weight="700" fill="${theme === 'dark' ? '#ffffff' : '#1f2937'}">
            ${wrapText(title, 40).map((line, i) => `
            <tspan x="60" dy="${i === 0 ? 0 : 70}">${line}</tspan>
            `).join('')}
          </text>
          
          <!-- Branding footer -->
          <text x="60" y="580" font-family="system-ui, -apple-system, sans-serif" font-size="28" font-weight="500" fill="${theme === 'dark' ? '#6b7280' : '#9ca3af'}">
            ${topicName}
          </text>
        </g>
      </svg>
    `;

    // Convert SVG to PNG would require a library, so for now return SVG
    // Social platforms generally support SVG for OG images
    return new Response(svg, {
      headers: {
        ...corsHeaders,
        'Content-Type': 'image/svg+xml',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });

  } catch (error) {
    console.error('Error generating OG image:', error);
    return new Response(
      JSON.stringify({ error: 'An internal error occurred' }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
});

/** Escape XML/SVG special characters to prevent injection. */
function xmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Only allow https image URLs; reject javascript:/data: and other schemes. */
function sanitizeImageUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:') return null;
    return xmlEscape(u.toString());
  } catch {
    return null;
  }
}

/** Allow only simple color formats (hex, rgb/rgba, or basic named colors). */
function sanitizeColor(value: string | null, fallback: string): string {
  if (!value) return fallback;
  const v = value.trim();
  const ok =
    /^#[0-9a-fA-F]{3,8}$/.test(v) ||
    /^rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*(,\s*[\d.]+\s*)?\)$/.test(v) ||
    /^[a-zA-Z]{3,20}$/.test(v);
  return ok ? v : fallback;
}

function wrapText(text: string, maxLength: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let currentLine = '';

  for (const word of words) {
    if ((currentLine + ' ' + word).trim().length <= maxLength) {
      currentLine = (currentLine + ' ' + word).trim();
    } else {
      if (currentLine) lines.push(currentLine);
      currentLine = word;
    }
  }
  
  if (currentLine) lines.push(currentLine);
  return lines.slice(0, 3); // Max 3 lines
}
