package com.iwrite.auth;

/** One response for closed/full/unknown/expired/revoked/consumed admission. */
public class AdmissionDeniedException extends RuntimeException {
    public static final String MESSAGE = "Inscrição indisponível. Verifique seu convite ou entre em contato com o suporte do beta.";

    public AdmissionDeniedException() {
        super(MESSAGE);
    }
}
