package io.nomino.app.audio

import io.nomino.app.data.NominoApi

object PushRegistration {
    suspend fun bind(api: NominoApi, device: String) = Unit
}
