#include "http_client.h"

#include <curl/curl.h>

#include <cctype>
#include <iomanip>
#include <memory>
#include <sstream>
#include <stdexcept>

namespace {
constexpr std::size_t max_response_bytes = 96 * 1024 * 1024;

std::size_t write_response(char* data, std::size_t size, std::size_t count, void* target) {
    const std::size_t bytes = size * count;
    auto& output = *static_cast<std::string*>(target);
    if (bytes > max_response_bytes - output.size()) return 0;
    output.append(data, bytes);
    return bytes;
}
}

std::string url_encode(const std::string& value) {
    std::ostringstream output;
    output << std::uppercase << std::hex;
    for (const unsigned char byte : value) {
        if (std::isalnum(byte) || byte == '-' || byte == '_' || byte == '.' || byte == '~') output << static_cast<char>(byte);
        else output << '%' << std::setw(2) << std::setfill('0') << static_cast<int>(byte);
    }
    return output.str();
}

HttpResponse http_request(const std::string& method, const std::string& url, const std::string& body,
                          const std::vector<std::pair<std::string, std::string>>& headers) {
    if (url.rfind("http://", 0) != 0 && url.rfind("https://", 0) != 0) throw std::runtime_error("仅支持 HTTP/HTTPS 接口地址。");
    static const int initialized = curl_global_init(CURL_GLOBAL_DEFAULT);
    if (initialized != CURLE_OK) throw std::runtime_error("无法初始化 HTTP 客户端。");
    std::unique_ptr<CURL, decltype(&curl_easy_cleanup)> curl(curl_easy_init(), curl_easy_cleanup);
    if (!curl) throw std::runtime_error("无法创建 HTTP 请求。");
    curl_slist* raw_headers = nullptr;
    for (const auto& header : headers) raw_headers = curl_slist_append(raw_headers, (header.first + ": " + header.second).c_str());
    std::unique_ptr<curl_slist, decltype(&curl_slist_free_all)> request_headers(raw_headers, curl_slist_free_all);
    HttpResponse response;
    curl_easy_setopt(curl.get(), CURLOPT_URL, url.c_str());
    curl_easy_setopt(curl.get(), CURLOPT_CUSTOMREQUEST, method.c_str());
    curl_easy_setopt(curl.get(), CURLOPT_HTTPHEADER, request_headers.get());
    curl_easy_setopt(curl.get(), CURLOPT_WRITEFUNCTION, write_response);
    curl_easy_setopt(curl.get(), CURLOPT_WRITEDATA, &response.body);
    curl_easy_setopt(curl.get(), CURLOPT_CONNECTTIMEOUT, 30L);
    curl_easy_setopt(curl.get(), CURLOPT_TIMEOUT, 180L);
    curl_easy_setopt(curl.get(), CURLOPT_NOSIGNAL, 1L);
    curl_easy_setopt(curl.get(), CURLOPT_FOLLOWLOCATION, 0L);
    if (url.rfind("http://127.0.0.1:", 0) == 0 || url.rfind("http://localhost:", 0) == 0) curl_easy_setopt(curl.get(), CURLOPT_NOPROXY, "*");
    if (!body.empty() || method == "POST") {
        curl_easy_setopt(curl.get(), CURLOPT_POSTFIELDS, body.data());
        curl_easy_setopt(curl.get(), CURLOPT_POSTFIELDSIZE_LARGE, static_cast<curl_off_t>(body.size()));
    }
    const auto result = curl_easy_perform(curl.get());
    if (result != CURLE_OK) throw std::runtime_error(std::string("HTTP 请求失败：") + curl_easy_strerror(result));
    curl_easy_getinfo(curl.get(), CURLINFO_RESPONSE_CODE, &response.status);
    return response;
}
