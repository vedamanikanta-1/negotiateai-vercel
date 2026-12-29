const { createClient } = require('@supabase/supabase-js');

// Simple in-memory rate limiter per warm serverless instance (max 5 requests / 10 mins per IP)
const rateMap = new Map();

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const ip = (req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim();
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const recent = (rateMap.get(ip) || []).filter((t) => now - t < windowMs);
  if (recent.length >= 5) {
    return res.status(429).json({ error: 'Too many submissions. Please wait 10 minutes and try again.' });
  }
  recent.push(now);
  rateMap.set(ip, recent);

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !supabaseKey) {
    return res.status(500).json({ error: 'Server database configuration is missing.' });
  }

  const supabase = createClient(supabaseUrl, supabaseKey);

  try {
    const { utr, mobile, email, profile } = req.body || {};

    const cleanUtr = String(utr || '').trim();
    const cleanMobile = String(mobile || '').replace(/\D/g, '').slice(-10);
    const cleanEmail = String(email || '').trim();

    if (!/^\d{12}$/.test(cleanUtr)) {
      return res.status(400).json({ error: 'Please enter a valid 12-digit UPI UTR / Reference number.' });
    }
    if (cleanMobile.length !== 10) {
      return res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (!profile || !profile.jobTitle) {
      return res.status(400).json({ error: 'Profile details missing. Please run "Analyze My Market Salary" first.' });
    }

    const { error } = await supabase.from('payment_submissions').insert([
      {
        utr: cleanUtr,
        mobile: cleanMobile,
        email: cleanEmail,
        profile,
        status: 'pending'
      }
    ]);

    if (error) {
      if (error.code === '23505') {
        return res.status(409).json({ error: 'This UTR has already been submitted. Use "Check Status" below once verified.' });
      }
      return res.status(500).json({ error: `Database error: ${error.message}` });
    }

    return res.status(200).json({
      success: true,
      message: 'Payment submitted! Your UTR will be verified within 15–30 minutes. Return here and enter your UTR + Mobile in "Check Status" to unlock your report.'
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Unexpected server error.' });
  }
};
