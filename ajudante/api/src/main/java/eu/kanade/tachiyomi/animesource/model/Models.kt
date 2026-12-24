@file:Suppress("PropertyName")

package eu.kanade.tachiyomi.animesource.model

import okhttp3.Headers

class SAnime {
    var url: String = ""
    var title: String = ""

    companion object {
        fun create() = SAnime()
    }
}

class SEpisode {
    var url: String = ""
    var name: String = ""
    var episode_number: Float = -1f

    companion object {
        fun create() = SEpisode()
    }
}

class AnimesPage(val animes: List<SAnime>, val hasNextPage: Boolean)

/** [headers]: o que o site exige para entregar o vídeo (quase sempre o Referer). */
data class Video(val videoUrl: String, val videoTitle: String, val headers: Headers? = null)
