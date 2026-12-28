
import { createClient } from "@supabase/supabase-js";

export default async function handler(req, res) {

  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      message: "Method not allowed"
    });
  }

  try {
    const {
      paymentId,
      utr,
      email,
      whatsapp,
      profile
    } = req.body || {};

    // Validate payment information
    if (!paymentId || !utr || !email || !whatsapp) {
      return res.status(400).json({
        success: false,
        message: "Please provide all required payment details."
      });
    }

    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_SECRET_KEY;

    if (!supabaseUrl || !supabaseKey) {
      throw new Error("Supabase configuration missing.");
    }

    // Connect to Supabase
    const supabase = createClient(
      supabaseUrl,
      supabaseKey
    );

    // Store payment submission
    const { data, error } = await supabase
      .from("payment_submissions")
      .insert({
        payment_id: paymentId,
        utr: utr.trim(),
        email: email.trim().toLowerCase(),
        whatsapp: whatsapp.trim(),
        profile: profile || {},
        amount: 199,
        status: "PAYMENT_SUBMITTED"
      })
      .select("payment_id")
      .single();

    if (error) {
      console.error("Supabase insert error:", {
        code: error.code,
        message: error.message
      });

      if (error.code === "23505") {
        return res.status(409).json({
          success: false,
          message: "This payment ID or UTR has already been submitted."
        });
      }

      throw new Error("Unable to save payment submission.");
    }

    console.log("Payment submission saved:", data.payment_id);

    return res.status(200).json({
      success: true,
      message: "Payment submitted for manual verification.",
      paymentId: data.payment_id
    });

  } catch (error) {

    console.error("PAYMENT SUBMISSION ERROR:", error);

    return res.status(500).json({
      success: false,
      message: error.message || "Payment submission failed."
    });
  }
}
