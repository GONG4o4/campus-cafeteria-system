const CONTENT_TYPES = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

function isSupabaseStorageConfigured() {
  return Boolean(
    process.env.SUPABASE_URL &&
      process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

async function uploadMenuImageToSupabase(buffer, fileName, extension) {
  const baseUrl = process.env.SUPABASE_URL.trim().replace(/\/+$/, "");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY.trim();
  const bucket = (process.env.SUPABASE_STORAGE_BUCKET || "menu-images").trim();
  const objectPath = `menu/${fileName}`;
  const contentType = CONTENT_TYPES[extension] || "application/octet-stream";

  const uploadUrl = `${baseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${objectPath}`;
  const response = await fetch(uploadUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${serviceKey}`,
      apikey: serviceKey,
      "Content-Type": contentType,
      "x-upsert": "true",
    },
    body: buffer,
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Supabase Storage upload failed (${response.status}): ${detail.slice(0, 200)}`);
  }

  return `${baseUrl}/storage/v1/object/public/${encodeURIComponent(bucket)}/${objectPath}`;
}

module.exports = {
  isSupabaseStorageConfigured,
  uploadMenuImageToSupabase,
};
