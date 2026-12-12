#include "nxoff_llama_jni.h"

#include <android/log.h>
#include <unistd.h>

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cstdint>
#include <exception>
#include <memory>
#include <mutex>
#include <sstream>
#include <string>
#include <vector>

#include "chat.h"
#include "common.h"
#include "llama.h"
#include "sampling.h"

namespace {

constexpr const char *LOG_TAG = "NxOffLlama";
constexpr int32_t DEFAULT_N_CTX = 2048;
constexpr int32_t DEFAULT_N_BATCH = 512;
constexpr int32_t CONTEXT_HEADROOM = 4;

#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)
#define LOGW(...) __android_log_print(ANDROID_LOG_WARN, LOG_TAG, __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)

void android_llama_log_cb(ggml_log_level level, const char *text, void * /*user_data*/) {
    if (!text) {
        return;
    }
    int android_level = ANDROID_LOG_INFO;
    if (level == GGML_LOG_LEVEL_ERROR) {
        android_level = ANDROID_LOG_ERROR;
    } else if (level == GGML_LOG_LEVEL_WARN) {
        android_level = ANDROID_LOG_WARN;
    } else if (level == GGML_LOG_LEVEL_DEBUG) {
        android_level = ANDROID_LOG_DEBUG;
    }
    __android_log_print(android_level, LOG_TAG, "%s", text);
}

struct NxOffSession {
    std::mutex mutex;
    std::atomic<bool> backend_initialized{false};
    std::atomic<bool> cancel_requested{false};
    std::atomic<bool> is_generating{false};

    llama_model *model = nullptr;
    llama_context *ctx = nullptr;
    common_chat_templates_ptr chat_templates;
    int32_t n_ctx = DEFAULT_N_CTX;
    int32_t n_threads = 4;

    void release_model_locked() {
        chat_templates.reset();
        if (ctx != nullptr) {
            llama_free(ctx);
            ctx = nullptr;
        }
        if (model != nullptr) {
            llama_model_free(model);
            model = nullptr;
        }
        n_ctx = DEFAULT_N_CTX;
    }
};

NxOffSession &get_session() {
    static NxOffSession session;
    return session;
}

bool abort_callback_fn(void *user_data) {
    auto *cancel_flag = static_cast<std::atomic<bool> *>(user_data);
    return cancel_flag != nullptr && cancel_flag->load(std::memory_order_acquire);
}

std::string jstring_to_std(JNIEnv *env, jstring jstr) {
    if (jstr == nullptr) {
        return "";
    }
    const char *chars = env->GetStringUTFChars(jstr, nullptr);
    if (chars == nullptr) {
        return "";
    }
    std::string out(chars);
    env->ReleaseStringUTFChars(jstr, chars);
    return out;
}

std::vector<std::string> jstring_array_to_vec(JNIEnv *env, jobjectArray arr) {
    std::vector<std::string> result;
    if (arr == nullptr) {
        return result;
    }
    const jsize len = env->GetArrayLength(arr);
    result.reserve(static_cast<size_t>(len));
    for (jsize i = 0; i < len; ++i) {
        auto jstr = static_cast<jstring>(env->GetObjectArrayElement(arr, i));
        result.push_back(jstring_to_std(env, jstr));
        if (jstr != nullptr) {
            env->DeleteLocalRef(jstr);
        }
    }
    return result;
}

bool is_valid_utf8(const char *str) {
    if (!str) {
        return true;
    }
    const auto *bytes = reinterpret_cast<const unsigned char *>(str);
    while (*bytes != 0x00) {
        int extra = 0;
        if ((*bytes & 0x80) == 0x00) {
            extra = 0;
        } else if ((*bytes & 0xE0) == 0xC0) {
            extra = 1;
        } else if ((*bytes & 0xF0) == 0xE0) {
            extra = 2;
        } else if ((*bytes & 0xF8) == 0xF0) {
            extra = 3;
        } else {
            return false;
        }
        ++bytes;
        for (int i = 0; i < extra; ++i) {
            if ((*bytes & 0xC0) != 0x80) {
                return false;
            }
            ++bytes;
        }
    }
    return true;
}

bool ends_with(const std::string &value, const std::string &suffix) {
    if (suffix.empty() || suffix.size() > value.size()) {
        return false;
    }
    return value.compare(value.size() - suffix.size(), suffix.size(), suffix) == 0;
}

int32_t resolve_thread_count(int32_t requested) {
    if (requested > 0) {
        return std::min<int32_t>(requested, 8);
    }
    const long online = sysconf(_SC_NPROCESSORS_ONLN);
    const int32_t cores = online > 0 ? static_cast<int32_t>(online) : 4;
    return std::max<int32_t>(2, std::min<int32_t>(4, cores - 2));
}

}  // namespace

extern "C" {

JNIEXPORT jint JNICALL
Java_com_nxoff_nativellama_LlamaEngineBridge_nativeInit(
    JNIEnv *env,
    jobject /*thiz*/,
    jstring native_lib_dir
) {
    auto &session = get_session();
    std::lock_guard<std::mutex> lock(session.mutex);

    if (session.backend_initialized.load(std::memory_order_acquire)) {
        return 0;
    }

    llama_log_set(android_llama_log_cb, nullptr);

    const std::string lib_dir = jstring_to_std(env, native_lib_dir);
    if (!lib_dir.empty()) {
        LOGI("Loading ggml backends from: %s", lib_dir.c_str());
        ggml_backend_load_all_from_path(lib_dir.c_str());
    }

    llama_backend_init();
    session.backend_initialized.store(true, std::memory_order_release);
    LOGI("llama.cpp backend initialized");
    return 0;
}

JNIEXPORT jstring JNICALL
Java_com_nxoff_nativellama_LlamaEngineBridge_nativeLoadModel(
    JNIEnv *env,
    jobject /*thiz*/,
    jstring model_path,
    jint n_ctx,
    jint n_threads,
    jboolean use_mmap
) {
    auto &session = get_session();
    std::lock_guard<std::mutex> lock(session.mutex);

    if (!session.backend_initialized.load(std::memory_order_acquire)) {
        return env->NewStringUTF("ERR:NOT_INITIALIZED:Backend is not initialized");
    }

    session.release_model_locked();

    const std::string path = jstring_to_std(env, model_path);
    if (path.empty()) {
        return env->NewStringUTF("ERR:INVALID_MODEL_PATH:Model path is empty");
    }

    llama_model_params model_params = llama_model_default_params();
    model_params.load_mode = (use_mmap == JNI_TRUE) ? LLAMA_LOAD_MODE_MMAP : LLAMA_LOAD_MODE_NONE;

    llama_model *loaded_model = llama_model_load_from_file(path.c_str(), model_params);
    if (loaded_model == nullptr) {
        LOGE("llama_model_load_from_file failed for: %s", path.c_str());
        return env->NewStringUTF("ERR:MODEL_LOAD_FAILED:Failed to load GGUF model file");
    }

    const int32_t trained_ctx = llama_model_n_ctx_train(loaded_model);
    const int32_t requested_ctx = n_ctx > 0 ? static_cast<int32_t>(n_ctx) : DEFAULT_N_CTX;
    const int32_t effective_ctx = trained_ctx > 0 ? std::min(requested_ctx, trained_ctx) : requested_ctx;
    const int32_t effective_threads = resolve_thread_count(static_cast<int32_t>(n_threads));

    llama_context_params ctx_params = llama_context_default_params();
    ctx_params.n_ctx = static_cast<uint32_t>(effective_ctx);
    ctx_params.n_batch = static_cast<uint32_t>(std::min(effective_ctx, DEFAULT_N_BATCH));
    ctx_params.n_ubatch = ctx_params.n_batch;
    ctx_params.n_threads = effective_threads;
    ctx_params.n_threads_batch = effective_threads;
    ctx_params.abort_callback = abort_callback_fn;
    ctx_params.abort_callback_data = &session.cancel_requested;

    llama_context *loaded_ctx = llama_init_from_model(loaded_model, ctx_params);
    if (loaded_ctx == nullptr) {
        LOGE("llama_init_from_model failed (n_ctx=%d)", effective_ctx);
        llama_model_free(loaded_model);
        return env->NewStringUTF("ERR:OUT_OF_MEMORY:Failed to allocate inference context");
    }

    session.model = loaded_model;
    session.ctx = loaded_ctx;
    session.n_ctx = effective_ctx;
    session.n_threads = effective_threads;
    session.chat_templates = common_chat_templates_init(loaded_model, "");
    session.cancel_requested.store(false, std::memory_order_release);

    LOGI("Model loaded successfully (n_ctx=%d, n_threads=%d)", effective_ctx, effective_threads);
    return env->NewStringUTF("OK");
}

JNIEXPORT jstring JNICALL
Java_com_nxoff_nativellama_LlamaEngineBridge_nativeGenerate(
    JNIEnv *env,
    jobject /*thiz*/,
    jobjectArray roles,
    jobjectArray contents,
    jint max_tokens,
    jfloat temperature,
    jfloat top_p,
    jint top_k,
    jfloat repeat_penalty,
    jobjectArray stop_sequences,
    jboolean enable_thinking,
    jobject callback
) {
    auto &session = get_session();
    std::lock_guard<std::mutex> lock(session.mutex);

    if (session.model == nullptr || session.ctx == nullptr) {
        return env->NewStringUTF("ERR:MODEL_NOT_LOADED:No model is currently loaded");
    }

    jclass cb_class = env->GetObjectClass(callback);
    jmethodID on_token_method = env->GetMethodID(cb_class, "onToken", "(Ljava/lang/String;)V");
    if (on_token_method == nullptr) {
        return env->NewStringUTF("ERR:INTERNAL_ERROR:Missing onToken callback method");
    }

    const auto role_vec = jstring_array_to_vec(env, roles);
    const auto content_vec = jstring_array_to_vec(env, contents);
    if (role_vec.size() != content_vec.size() || role_vec.empty()) {
        return env->NewStringUTF("ERR:INVALID_ARGUMENT:Messages array is invalid or empty");
    }

    const auto stops_input = jstring_array_to_vec(env, stop_sequences);
    std::vector<std::string> stops = stops_input;

    session.cancel_requested.store(false, std::memory_order_release);
    session.is_generating.store(true, std::memory_order_release);

    std::string formatted_prompt;
    try {
        common_chat_templates_inputs inputs;
        inputs.messages.reserve(role_vec.size());
        for (size_t i = 0; i < role_vec.size(); ++i) {
            common_chat_msg msg;
            msg.role = role_vec[i];
            msg.content = content_vec[i];
            inputs.messages.push_back(std::move(msg));
        }
        inputs.add_generation_prompt = true;
        inputs.use_jinja = true;
        inputs.enable_thinking = (enable_thinking == JNI_TRUE);

        if (session.chat_templates) {
            try {
                auto applied = common_chat_templates_apply(session.chat_templates.get(), inputs);
                formatted_prompt = applied.prompt.str();
                for (const auto &s : applied.additional_stops) {
                    if (!s.empty()) {
                        stops.push_back(s);
                    }
                }
            } catch (const std::exception &e) {
                LOGW("Jinja template failed (%s); falling back to non-Jinja template", e.what());
                inputs.use_jinja = false;
                auto applied = common_chat_templates_apply(session.chat_templates.get(), inputs);
                formatted_prompt = applied.prompt.str();
                for (const auto &s : applied.additional_stops) {
                    if (!s.empty()) {
                        stops.push_back(s);
                    }
                }
            }
        }
    } catch (const std::exception &e) {
        session.is_generating.store(false, std::memory_order_release);
        std::string msg = std::string("ERR:GENERATION_FAILED:Chat template formatting failed: ") + e.what();
        return env->NewStringUTF(msg.c_str());
    }

    if (formatted_prompt.empty()) {
        session.is_generating.store(false, std::memory_order_release);
        return env->NewStringUTF("ERR:GENERATION_FAILED:Formatted prompt is empty");
    }

    // Prevent duplicate BOS token if the chat template already emitted the model's BOS piece.
    const llama_vocab *vocab = llama_model_get_vocab(session.model);
    const llama_token bos_tok = llama_vocab_bos(vocab);
    bool add_bos_special = true;
    if (bos_tok != LLAMA_TOKEN_NULL) {
        const std::string bos_piece = common_token_to_piece(vocab, bos_tok, true);
        if (!bos_piece.empty() && formatted_prompt.compare(0, bos_piece.size(), bos_piece) == 0) {
            add_bos_special = false;
        }
    }

    const auto prompt_tokens = common_tokenize(session.ctx, formatted_prompt, add_bos_special, true);
    const int32_t n_prompt = static_cast<int32_t>(prompt_tokens.size());
    if (n_prompt <= 0) {
        session.is_generating.store(false, std::memory_order_release);
        return env->NewStringUTF("ERR:GENERATION_FAILED:Tokenized prompt is empty");
    }
    if (n_prompt >= session.n_ctx - CONTEXT_HEADROOM) {
        session.is_generating.store(false, std::memory_order_release);
        return env->NewStringUTF("ERR:CONTEXT_OVERFLOW:Prompt exceeds configured context length");
    }

    llama_memory_clear(llama_get_memory(session.ctx), false);

    common_batch batch(session.ctx);
    const int32_t batch_cap = std::min<int32_t>(DEFAULT_N_BATCH, session.n_ctx);

    for (int32_t i = 0; i < n_prompt; i += batch_cap) {
        if (session.cancel_requested.load(std::memory_order_acquire)) {
            session.is_generating.store(false, std::memory_order_release);
            const std::string cancelled_res = "OK:0:" + std::to_string(n_prompt) + ":0:cancelled";
            return env->NewStringUTF(cancelled_res.c_str());
        }

        const int32_t cur_size = std::min<int32_t>(n_prompt - i, batch_cap);
        batch.clear();
        for (int32_t j = 0; j < cur_size; ++j) {
            const bool want_logit = (i + j == n_prompt - 1);
            batch.add(prompt_tokens[static_cast<size_t>(i + j)], i + j, 0, want_logit);
        }

        if (llama_process(session.ctx, LLAMA_PROCESS_TYPE_DECODE, batch.get()) != 0) {
            const bool cancelled = session.cancel_requested.load(std::memory_order_acquire);
            session.is_generating.store(false, std::memory_order_release);
            if (cancelled) {
                const std::string cancelled_res = "OK:0:" + std::to_string(n_prompt) + ":0:cancelled";
                return env->NewStringUTF(cancelled_res.c_str());
            }
            return env->NewStringUTF("ERR:GENERATION_FAILED:Prefill decode failed");
        }
    }

    common_params_sampling sparams;
    sparams.temp = temperature;
    sparams.top_p = top_p;
    sparams.top_k = top_k;
    sparams.penalty_last_n = 64;
    sparams.penalty_repeat = repeat_penalty > 0.0f ? repeat_penalty : 1.15f;

    common_sampler *sampler = common_sampler_init(session.model, sparams);
    if (sampler == nullptr) {
        session.is_generating.store(false, std::memory_order_release);
        return env->NewStringUTF("ERR:GENERATION_FAILED:Failed to initialize sampler");
    }

    // Seed repetition penalty window with prompt tokens so short prompts are not echoed verbatim.
    for (const llama_token tok : prompt_tokens) {
        common_sampler_accept(sampler, tok, false);
    }

    const int32_t max_new = max_tokens > 0 ? static_cast<int32_t>(max_tokens) : 512;
    const int32_t max_pos = session.n_ctx - CONTEXT_HEADROOM;

    int32_t cur_pos = n_prompt;
    int32_t generated_tokens = 0;
    int64_t ttft_ms = -1;
    std::string utf8_buffer;
    std::string generated_text;
    std::string finish_reason = "length";

    const auto t_start = std::chrono::steady_clock::now();

    while (generated_tokens < max_new && cur_pos < max_pos) {
        if (session.cancel_requested.load(std::memory_order_acquire)) {
            finish_reason = "cancelled";
            break;
        }

        const llama_token next_token = common_sampler_sample(sampler, session.ctx, -1);
        common_sampler_accept(sampler, next_token, true);

        if (llama_vocab_is_eog(vocab, next_token)) {
            finish_reason = "stop";
            break;
        }

        const std::string piece = common_token_to_piece(session.ctx, next_token);
        utf8_buffer += piece;
        ++generated_tokens;

        if (ttft_ms < 0) {
            ttft_ms = std::chrono::duration_cast<std::chrono::milliseconds>(
                std::chrono::steady_clock::now() - t_start
            ).count();
        }

        if (is_valid_utf8(utf8_buffer.c_str()) && !utf8_buffer.empty()) {
            generated_text += utf8_buffer;

            bool hit_stop = false;
            for (const auto &stop : stops) {
                if (ends_with(generated_text, stop)) {
                    hit_stop = true;
                    break;
                }
            }

            if (hit_stop) {
                utf8_buffer.clear();
                finish_reason = "stop";
                break;
            }

            jstring jtoken = env->NewStringUTF(utf8_buffer.c_str());
            if (jtoken != nullptr) {
                env->CallVoidMethod(callback, on_token_method, jtoken);
                env->DeleteLocalRef(jtoken);
            }
            utf8_buffer.clear();
        }

        batch.clear();
        batch.add(next_token, cur_pos, 0, true);
        if (llama_process(session.ctx, LLAMA_PROCESS_TYPE_DECODE, batch.get()) != 0) {
            finish_reason = session.cancel_requested.load(std::memory_order_acquire) ? "cancelled" : "error";
            break;
        }
        ++cur_pos;
    }

    common_sampler_free(sampler);
    session.is_generating.store(false, std::memory_order_release);

    const auto t_end = std::chrono::steady_clock::now();
    const auto elapsed_ms = std::chrono::duration_cast<std::chrono::milliseconds>(t_end - t_start).count();

    if (finish_reason == "error") {
        return env->NewStringUTF("ERR:GENERATION_FAILED:Decode failed during generation");
    }

    std::ostringstream out;
    out << "OK:" << generated_tokens << ":" << n_prompt << ":" << elapsed_ms << ":" << finish_reason << ":" << (ttft_ms >= 0 ? ttft_ms : 0);
    return env->NewStringUTF(out.str().c_str());
}

JNIEXPORT void JNICALL
Java_com_nxoff_nativellama_LlamaEngineBridge_nativeRequestStop(
    JNIEnv * /*env*/,
    jobject /*thiz*/
) {
    get_session().cancel_requested.store(true, std::memory_order_release);
}

JNIEXPORT void JNICALL
Java_com_nxoff_nativellama_LlamaEngineBridge_nativeUnloadModel(
    JNIEnv * /*env*/,
    jobject /*thiz*/
) {
    auto &session = get_session();
    session.cancel_requested.store(true, std::memory_order_release);
    std::lock_guard<std::mutex> lock(session.mutex);
    session.release_model_locked();
    session.cancel_requested.store(false, std::memory_order_release);
    LOGI("Model unloaded");
}

JNIEXPORT void JNICALL
Java_com_nxoff_nativellama_LlamaEngineBridge_nativeShutdown(
    JNIEnv * /*env*/,
    jobject /*thiz*/
) {
    auto &session = get_session();
    session.cancel_requested.store(true, std::memory_order_release);
    std::lock_guard<std::mutex> lock(session.mutex);
    session.release_model_locked();
    if (session.backend_initialized.exchange(false, std::memory_order_acq_rel)) {
        llama_backend_free();
        LOGI("llama.cpp backend freed");
    }
}

JNIEXPORT jstring JNICALL
Java_com_nxoff_nativellama_LlamaEngineBridge_nativeSystemInfo(
    JNIEnv *env,
    jobject /*thiz*/
) {
    const char *info = llama_print_system_info();
    return env->NewStringUTF(info ? info : "");
}

}  // extern "C"
