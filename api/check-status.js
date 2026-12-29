const { createClient } = require('@supabase/supabase-js');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !supabaseKey) {
    return res.status(500).json({ error: 'Server database configuration is missing.' });
  }

  const supabase = createClient(supabaseUrl, supabaseKey);

  try {
    const { utr, mobile } = req.body || {};
    const cleanUtr = String(utr || '').trim();
    const cleanMobile = String(mobile || '').replace(/\D/g, '').slice(-10);

    if (!/^\d{12}$/.test(cleanUtr) || cleanMobile.length !== 10) {
      return res.status(400).json({ error: 'Enter a valid 12-digit UTR and 10-digit mobile number.' });
    }

    const { data, error } = await supabase
      .from('payment_submissions')
      .select('status, report, profile')
      .eq('utr', cleanUtr)
      .eq('mobile', cleanMobile)
      .single();

    if (error || !data) {
      return res.status(404).json({ error: 'No payment record found matching that UTR and mobile number.' });
    }

    if (data.status !== 'verified' || !data.report) {
      return res.status(200).json({
        verified: false,
        status: data.status,
        message: 'Your payment is still pending verification. Please check back in a few minutes.'
      });
    }

    return res.status(200).json({
      verified: true,
      profile: data.profile,
      report: data.report
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error.' });
  }
};
