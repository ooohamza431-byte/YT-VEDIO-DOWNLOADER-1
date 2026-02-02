export default {
  async fetch(request) {
    const url = new URL(request.url);
    const youtubeUrl = url.searchParams.get('url');
    const format = url.searchParams.get('format') || 'mp4';
    const quality = url.searchParams.get('quality') || '360';
    
    // CORS Headers
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    if (!youtubeUrl) {
      return jsonResponse({
        error: false,
        message: 'Y2Mate YouTube Downloader API',
        usage: '/?url=YOUTUBE_URL&format=mp4/mp3&quality=144/360/720',
        example: '/?url=https://youtube.com/watch?v=dQw4w9WgXcQ&format=mp4&quality=720',
        endpoints: {
          info: '/?url=URL',
          download: '/download?url=URL&format=mp4/mp3&quality=360/720',
          direct: '/direct?url=URL'
        }
      }, 200, corsHeaders);
    }

    const videoId = extractVideoId(youtubeUrl);
    if (!videoId) {
      return jsonResponse({
        error: true,
        message: 'Invalid YouTube URL'
      }, 400, corsHeaders);
    }

    // Handle different endpoints
    if (url.pathname === '/download') {
      return await handleY2MateDownload(videoId, format, quality, corsHeaders);
    }

    if (url.pathname === '/direct') {
      return await handleDirectDownload(videoId, corsHeaders);
    }

    // Default: Get video info
    return await getVideoInfoFromY2Mate(videoId, corsHeaders);
  }
};

// ============================
// Main Y2Mate Functions
// ============================
async function getVideoInfoFromY2Mate(videoId, corsHeaders) {
  try {
    // Step 1: Get analysis page
    const analyzeUrl = `https://v6.www-y2mate.com/youtube/${videoId}`;
    
    const response = await fetch(analyzeUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.5',
        'Referer': 'https://www-y2mate.com/',
      }
    });

    if (!response.ok) {
      throw new Error(`Y2Mate analysis failed: ${response.status}`);
    }

    const html = await response.text();
    
    // Extract video info
    const titleMatch = html.match(/<title>([^<]+)<\/title>/);
    const title = titleMatch ? titleMatch[1].replace(' - y2mate', '').trim() : `Video ${videoId}`;
    
    // Extract download options
    const formats = extractFormatsFromY2Mate(html);
    
    return jsonResponse({
      success: true,
      videoId: videoId,
      title: title,
      thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      formats: formats,
      y2mate_url: `https://v6.www-y2mate.com/youtube/${videoId}`,
      download_links: {
        mp4_360: `/download?videoId=${videoId}&format=mp4&quality=360`,
        mp4_720: `/download?videoId=${videoId}&format=mp4&quality=720`,
        mp3_128: `/download?videoId=${videoId}&format=mp3&quality=128`,
        direct: `/direct?videoId=${videoId}`
      }
    }, 200, corsHeaders);

  } catch (error) {
    return jsonResponse({
      error: true,
      message: error.message,
      fallback: `https://v6.www-y2mate.com/youtube/${videoId}`
    }, 500, corsHeaders);
  }
}

async function handleY2MateDownload(videoId, format, quality, corsHeaders) {
  try {
    // Step 1: Get k__id from analysis page
    const analyzeUrl = `https://v6.www-y2mate.com/youtube/${videoId}`;
    
    const analyzeResponse = await fetch(analyzeUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': 'https://www-y2mate.com/',
      }
    });

    const html = await analyzeResponse.text();
    
    // Extract k__id (Y2Mate's internal ID)
    const kIdMatch = html.match(/k__id\s*=\s*["']([^"']+)["']/);
    const kId = kIdMatch ? kIdMatch[1] : null;
    
    if (!kId) {
      throw new Error('Could not extract k__id from Y2Mate');
    }

    // Step 2: Call Y2Mate convert API
    const convertUrl = 'https://v6.www-y2mate.com/api/convert';
    
    const formData = new URLSearchParams();
    formData.append('k_query', `https://www.youtube.com/watch?v=${videoId}`);
    formData.append('k_page', 'youtube');
    formData.append('hl', 'en');
    formData.append('q_auto', '0');
    
    // Set format based on parameters
    if (format === 'mp3') {
      formData.append('format', 'mp3');
      formData.append('quality', '128');
    } else {
      formData.append('format', 'mp4');
      formData.append('quality', quality);
    }

    const convertResponse = await fetch(convertUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': analyzeUrl,
        'Origin': 'https://v6.www-y2mate.com',
        'X-Requested-With': 'XMLHttpRequest'
      },
      body: formData.toString()
    });

    if (!convertResponse.ok) {
      throw new Error(`Y2Mate conversion failed: ${convertResponse.status}`);
    }

    const convertData = await convertResponse.json();
    
    if (convertData.status !== 'ok') {
      throw new Error(`Y2Mate error: ${convertData.mess || 'Unknown error'}`);
    }

    // Step 3: Extract download URL
    const downloadUrl = convertData.dlink || convertData.url;
    
    if (!downloadUrl) {
      throw new Error('No download URL returned from Y2Mate');
    }

    // Step 4: Redirect to download URL
    return Response.redirect(downloadUrl, 302);

  } catch (error) {
    return jsonResponse({
      error: true,
      message: error.message,
      direct_y2mate: `https://v6.www-y2mate.com/youtube/${videoId}`,
      alternative_methods: [
        `https://ssyoutube.com/watch?v=${videoId}`,
        `https://en.y2mate.net/youtube/${videoId}`,
        `https://yt5s.com/en?q=https://youtube.com/watch?v=${videoId}`
      ]
    }, 500, corsHeaders);
  }
}

async function handleDirectDownload(videoId, corsHeaders) {
  try {
    // Direct approach using Y2Mate's pattern
    const response = await fetch(`https://v6.www-y2mate.com/youtube/${videoId}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });

    const html = await response.text();
    
    // Extract direct download links from page
    const videoLinks = extractDirectLinks(html);
    
    if (videoLinks.length === 0) {
      throw new Error('No direct links found');
    }

    return jsonResponse({
      success: true,
      videoId: videoId,
      links: videoLinks,
      y2mate_page: `https://v6.www-y2mate.com/youtube/${videoId}`
    }, 200, corsHeaders);

  } catch (error) {
    return jsonResponse({
      error: true,
      message: error.message,
      direct_link: `https://v6.www-y2mate.com/youtube/${videoId}`
    }, 500, corsHeaders);
  }
}

// ============================
// Helper Functions
// ============================
function extractVideoId(url) {
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/)([^&?#]+)/,
    /youtube\.com\/embed\/([^&?#]+)/,
    /youtube\.com\/v\/([^&?#]+)/
  ];
  
  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match && match[1]) return match[1];
  }
  return null;
}

function extractFormatsFromY2Mate(html) {
  const formats = [];
  
  // Extract MP4 formats
  const mp4Matches = html.match(/<a[^>]*data-fquality=["'](\d+)["'][^>]*data-ftype=["']mp4["'][^>]*>/g) || [];
  mp4Matches.forEach(match => {
    const qualityMatch = match.match(/data-fquality=["'](\d+)["']/);
    const ftypeMatch = match.match(/data-ftype=["']([^"']+)["']/);
    
    if (qualityMatch && ftypeMatch) {
      formats.push({
        quality: `${qualityMatch[1]}p`,
        type: ftypeMatch[1],
        format: 'video'
      });
    }
  });
  
  // Extract MP3 formats
  const mp3Matches = html.match(/<a[^>]*data-fquality=["'](\d+)["'][^>]*data-ftype=["']mp3["'][^>]*>/g) || [];
  mp3Matches.forEach(match => {
    const qualityMatch = match.match(/data-fquality=["'](\d+)["']/);
    const ftypeMatch = match.match(/data-ftype=["']([^"']+)["']/);
    
    if (qualityMatch && ftypeMatch) {
      formats.push({
        quality: `${qualityMatch[1]}kbps`,
        type: ftypeMatch[1],
        format: 'audio'
      });
    }
  });
  
  return formats;
}

function extractDirectLinks(html) {
  const links = [];
  
  // Pattern 1: Direct download URLs in href
  const hrefPattern = /href=["'](https?:\/\/[^"']*\.(?:mp4|mp3|webm|m4a)[^"']*)["']/gi;
  let match;
  
  while ((match = hrefPattern.exec(html)) !== null) {
    if (match[1].includes('y2mate.com')) {
      links.push({
        url: match[1],
        type: match[1].includes('.mp3') ? 'audio' : 'video'
      });
    }
  }
  
  // Pattern 2: URLs in data-downloadurl
  const dataPattern = /data-downloadurl=["']([^"']+)["']/g;
  
  while ((match = dataPattern.exec(html)) !== null) {
    if (match[1].startsWith('http')) {
      links.push({
        url: match[1],
        type: 'direct'
      });
    }
  }
  
  return links;
}

function jsonResponse(data, status = 200, corsHeaders = {}) {
  return new Response(JSON.stringify(data, null, 2), {
    status: status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders
    }
  });
}