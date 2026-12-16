(function () {
    var keys = new Array();
    keys[0] = "artistTooltip";
    keys[1] = "movieTooltip";

    chrome.storage.local.get(keys, function (result) {
        if (result) {
            var valArtistTooltip = result.artistTooltip;
            var valMovieTooltip = result.movieTooltip;
        } else {
            var valArtistTooltip = null;
            var valMovieTooltip = null;
        }

        // ARTIST TOOLTIP
        if (valArtistTooltip == "1" || valArtistTooltip == null) {
            $('a[href^="/tvurce/"], [href^="https://www.csfd.cz/tvurce/"]')
                .not('a[href*="/videa/"]')
                .not('a[href*="/autogram/"]')
                .not('a[href*="/zajimavosti/"]')
                .not('a[href*="/galerie/"]')
                .not('a[href*="/oceneni/"]')
                .not('a[href$="/diskuze/"]')
                .attr('rel', 'artist-info');
        }

        function getArtistProfile(url, e) {
            var content;
            return $.ajax({
                url: url,
                type: "GET",
                async: true,
                //headers: {'X-Requested-With':null},
                success: function (data) {
                    // ignore if there are some redirect
                    if (typeof data.redirect == 'undefined') {
                        var $profile = $(data).find('.creator-profile');
                        if ($profile.length === 0) {
                            return false;
                        }
                        // remove photo copyright if exists
                        $profile.find('.creator-profile-footer').remove();
                        $profile.find('.action-panel').remove();
                        $profile.find('.fans-box-mobile').remove();

                        // add artist's filmography
                        var filmography = "";
                        var $rows = $(data).find('.creator-filmography .updated-box-content tr');
                        for (var i = 1; i < Math.min($rows.length, 4); i++) {
                            filmography += $rows.get(i).outerHTML;
                        }

                        // Combine profile and filmography table safely
                        content = $profile.prop('outerHTML') + '<table width="100%">' + filmography + '</table>';


                        // use the content in a popup
                        fillUpArtistPopup(content, e);
                        // store to the cache
                        storeToCache(CacheType.ARTIST, normalizeArtistObject(content, $.now()), getCsfdIdFromUrl(url));
                    }
                }
            });
        }

        function fillUpArtistPopup(content, e) {

            $('<div class="artist-tooltip">' + content + '</div>').appendTo('body').fadeIn('fast');
            $('div.artist-tooltip').css({
                'top': e.pageY - ($('div.artist-tooltip').height() / 2) - 5,
                'left': e.pageX + 15
            });
        }

        function createArtistPopup(e) {
            var artist_link = $(this).attr('href');
            var artist_link_prefix = "";

            if (artist_link.match("^https://www.csfd.cz/")) {
                artist_link_prefix = "";
            } else {
                artist_link_prefix = "https://www.csfd.cz";
            }
            var urls = [
                artist_link_prefix + artist_link + "galerie/?sort=sort_average",
                artist_link_prefix + artist_link + "oceneni/?sort=sort_average",
                artist_link_prefix + artist_link + "autogram/?sort=sort_average",
                artist_link_prefix + artist_link + "zajimavosti/?sort=sort_average",
                artist_link_prefix + artist_link + "?sort=sort_average"
            ];

            // check the cache
            var cache;
            var content;

            $.when(retrieveFromCache(CacheType.ARTIST, getCsfdIdFromUrl(urls[urls.length - 1]))).then(function (result) {
                cache = result;
                if (typeof cache != 'undefined' && cache != null && cache.tooltipContent != null) {
                    content = cache.tooltipContent;
                    fillUpArtistPopup(content, e);
                } else {
                    // not cached yet
                    tryGetArtistProfile(urls, urls.length - 1, e);
                }
            });

            $(this).bind('mousemove', function (e) {
                $('div.artist-tooltip').css({
                    'top': e.pageY - ($('div.artist-tooltip').height() / 2) - 5,
                    'left': e.pageX + 15
                });
            });
        }

        function tryGetArtistProfile(urls, i, e) {
            $.when(getArtistProfile(urls[i], e)).done(function (result) {
                if (typeof result.redirect == 'undefined') {
                    i = 0;
                    return;
                } else {
                    i--;
                    if (i >= 0) {
                        tryGetArtistProfile(urls, i, e);
                    } else {
                        return;
                    }
                }
            });
        }

        function destroyArtistPopup() {
            $('div.artist-tooltip').remove();
        }

        $('[rel=artist-info]').hoverIntent({
            over: createArtistPopup,
            out: destroyArtistPopup,
            interval: 400, // delay before 'over'
            timeout: 200 // delay before 'out'
        });

        // MOVIE TOOLTIP
        if (valMovieTooltip == "1" || valMovieTooltip == null) {
            $('a[href^="/film/"], [href^="https://www.csfd.cz/film/"]')
                .not('a[href*="/videa/"]')
                .not('a[href*="/bazar/"]')
                .not('a[href*="/oceneni/"]')
                .not('a[href*="/zajimavosti/"]')
                .not('a[href*="/recenze/"]:not([href*="?review="])')
                .not('a[href*="/galerie/"]')
                .not('a[href*="/filmoteka/"]')
                .not('a[href*="/komentare/"]')
                .not('a[href*="/diskuze/"]')
                .not('a[href*="/epizody/"]')
                .not('a[href*="-serie-"]')
                // using regex: starts with /film, continuing with digits, arbitrary characters, / and digits again
                .filter(function () {
                    return !this.href.match(/film\/\d*[a-zA-z0-9-]*\/{1}\d{1,}/);
                })
                .attr('rel', 'movie-info');
        }

        function parseRatingValue(raw) {
            if (raw === undefined || raw === null || raw === '') {
                return null;
            }
            var normalized = String(raw).trim().replace(',', '.');
            var num = parseFloat(normalized);
            if (isNaN(num)) {
                return null;
            }
            if (num === 0) {
                return 0;
            }
            if (num > 0 && num <= 5 && Math.round(num * 2) === num * 2) {
                return num;
            }
            if (num >= 10 && num <= 100 && num % 10 === 0) {
                return num / 20;
            }
            return null;
        }

        function parseStarsClass(cls) {
            if (!cls) {
                return null;
            }
            var halfDashMatch = cls.match(/\bstars-([0-4])[-_.]5\b/);
            if (halfDashMatch) {
                return parseInt(halfDashMatch[1], 10) + 0.5;
            }
            var halfTwoDigitMatch = cls.match(/\bstars-([0-4])5\b/);
            if (halfTwoDigitMatch) {
                return parseInt(halfTwoDigitMatch[1], 10) + 0.5;
            }
            var percentMatch = cls.match(/\bstars-(10|20|30|40|50|60|70|80|90|100)\b/);
            if (percentMatch) {
                return parseInt(percentMatch[1], 10) / 20;
            }
            var intMatch = cls.match(/\bstars-([0-5])\b/);
            if (intMatch) {
                return parseInt(intMatch[1], 10);
            }
            return null;
        }

        function extractUserRating($data) {
            var detectedRating = null;
            var $myRatings = $data.find('.my-rating');
            var $starWidgets = $myRatings.length > 0
                ? $myRatings.find('.stars-rating')
                : $data.find('.box-rating .stars-rating');

            // 1. Check active star/trash elements inside .stars-rating
            $starWidgets.each(function () {
                if (detectedRating !== null) {
                    return false;
                }
                var $starsRating = $(this);
                var $activeItems = $starsRating.find('.active, .selected, .half-active, .active-half');

                if ($activeItems.length > 0) {
                    var maxStars = null;
                    var hasTrash = false;

                    $activeItems.each(function () {
                        var $el = $(this);
                        var cls = $el.attr('class') || '';
                        var isHalfEl = /\b(half|half-active|active-half|star-half)\b/.test(cls);
                        var parsed = parseRatingValue($el.attr('data-rating'));

                        if (parsed === null) {
                            var starMatch = cls.match(/\bstar-(0|10|20|30|40|50|60|70|80|90|100|[0-4][-_.]5|[1-5])\b/);
                            if (starMatch) {
                                parsed = parseRatingValue(starMatch[1].replace(/[-_]/g, '.'));
                            } else if ($el.hasClass('trash')) {
                                parsed = 0;
                            }
                        }

                        if (parsed !== null && parsed >= 1 && Number.isInteger(parsed) && isHalfEl) {
                            parsed = parsed - 0.5;
                        }

                        if (parsed === 0) {
                            hasTrash = true;
                        } else if (parsed !== null && (maxStars === null || parsed > maxStars)) {
                            maxStars = parsed;
                        }
                    });

                    if (maxStars !== null) {
                        detectedRating = maxStars;
                        return false;
                    }
                    if (hasTrash) {
                        detectedRating = 0;
                        return false;
                    }

                    // Fallback: count active .star elements if they have no data-rating/star-N class
                    var $activeStars = $starsRating.find('.star.active, .star.selected, .star.half-active, .star.active-half').not('.trash, .star-0');
                    if ($activeStars.length > 0) {
                        var counted = 0;
                        $activeStars.each(function () {
                            var cls = $(this).attr('class') || '';
                            if (/\b(half|half-active|active-half|star-half)\b/.test(cls)) {
                                counted += 0.5;
                            } else {
                                counted += 1;
                            }
                        });
                        if (counted >= 0.5 && counted <= 5) {
                            detectedRating = counted;
                            return false;
                        }
                    }
                }

                // Check data-rating or stars-N class directly on .stars-rating
                var widgetDataRating = parseRatingValue($starsRating.attr('data-rating'));
                if (widgetDataRating !== null) {
                    detectedRating = widgetDataRating;
                    return false;
                }
                var widgetClassRating = parseStarsClass($starsRating.attr('class') || '');
                if (widgetClassRating !== null) {
                    detectedRating = widgetClassRating;
                    return false;
                }
            });

            // 2. Fallback: static .stars element inside .my-rating only (never .others-rating)
            if (detectedRating === null && $myRatings.length > 0) {
                $myRatings.find('.stars').each(function () {
                    var cls = $(this).attr('class') || '';
                    var classRating = parseStarsClass(cls);
                    if (classRating !== null) {
                        detectedRating = classRating;
                        return false;
                    }
                    if ($(this).hasClass('trash')) {
                        detectedRating = 0;
                        return false;
                    }
                });
            }

            return detectedRating;
        }

        function formatUserRatingHtml(userRating) {
            if (userRating === null || typeof userRating === 'undefined') {
                return "";
            }
            if (userRating === 0) {
                return '<div class="my-rating-tooltip my-rating-trash">' +
                    '<span class="my-rating-label">Moje hodnocení</span>' +
                    '<span class="my-rating-odpad">odpad!</span>' +
                    '</div>';
            }
            var starsHtml = '';
            for (var s = 1; s <= 5; s++) {
                if (userRating >= s) {
                    starsHtml += '<span class="my-star-filled">&#9733;</span>';
                } else if (userRating >= s - 0.5) {
                    starsHtml += '<span class="my-star-half"><span class="my-star-half-fill">&#9733;</span><span class="my-star-empty">&#9733;</span></span>';
                } else {
                    starsHtml += '<span class="my-star-empty">&#9733;</span>';
                }
            }
            return '<div class="my-rating-tooltip">' +
                '<span class="my-rating-label">Moje hodnocení</span>' +
                '<span class="my-rating-stars">' + starsHtml + '</span>' +
                '</div>';
        }

        function getMovieProfile(url, e) {
            var content;
            return $.ajax({
                url: url,
                type: "GET",
                async: true,
                cache: true,
                success: function (data) {
                    // ignore if there is some redirection
                    if (typeof data.redirect == 'undefined') {
                        var $data = $(data);
                        var content = "<table border=\"0\" data-tooltip-ver=\"3\"><tr><td>";
                        var poster = $data.find('.film-posters').get(0);
                        if (typeof poster == 'undefined') {
                            return false;
                        }
                        content += poster.outerHTML;
                        content += "<br>";
                        var rating = $data.find('.film-rating-average').last().text();
                        var ratingNumbersOnly = parseInt(rating);
                        if (ratingNumbersOnly >= 70) {
                            rating = "<div id=\"rating-good\">" + rating + "</div>";
                        } else if (ratingNumbersOnly < 70 && ratingNumbersOnly >= 30) {
                            rating = "<div id=\"rating-average\">" + rating + "</div>";
                        } else if (ratingNumbersOnly < 30) {
                            rating = "<div id=\"rating-trash\">" + rating + "</div>";
                        }
                        content += rating;

                        var userRatingHtml = formatUserRatingHtml(extractUserRating($data));

                        // Function to finalize and show popup
                        var finalizePopup = function (imdbRatingHtml) {
                            if (imdbRatingHtml) {
                                content += imdbRatingHtml;
                            }
                            if (userRatingHtml) {
                                content += userRatingHtml;
                            }

                            content += "</td><td>";
                            content += $data.find('.film-info h1').get(0).outerHTML;
                            content += $data.find('.film-info .genres').get(0).outerHTML;
                            content += $data.find('.film-info .origin').get(0).outerHTML;
                            var creators = $data.find('.film-info .creators').text();
                            creators = creators.substr(0, 500);
                            creators = creators.replace('Režie:', '<br><strong>Režie:</strong>');
                            creators = creators.replace('Předloha:', '<br><strong>Předloha:</strong>');
                            creators = creators.replace('Kamera:', '<br><strong>Kamera:</strong>');
                            creators = creators.replace('Hudba:', '<br><strong>Hudba:</strong>');
                            creators = creators.replace('Hrají:', '<br><strong>Hrají:</strong>');
                            creators = creators.replace('Scénář:', '<br><strong>Scénář:</strong>');
                            creators += " ...";
                            content += creators;
                            content += "</td></tr></table>"

                            if (content == null) {
                                return false;
                            }
                            // use the content in a popup
                            fillUpMoviePopup(content, e);

                            // store to the cache
                            storeToCache(CacheType.MOVIE, normalizeMovieObject(null, content, null, null, $.now()), getCsfdIdFromUrl(url));
                        };

                        // Check for IMDB link
                        var imdbLink = $(data).find('a.button-imdb').attr('href');
                        if (imdbLink) {
                            var imdbIdParts = imdbLink.split('/');
                            var imdbId = "";
                            if (imdbIdParts[imdbIdParts.length - 1] == "" || "combined" == imdbIdParts[imdbIdParts.length - 1]) {
                                imdbId = imdbIdParts[imdbIdParts.length - 2];
                            } else {
                                imdbId = imdbIdParts[imdbIdParts.length - 1];
                            }

                            var apiKey = "ba1f4581";
                            var apiUrl = "https://www.omdbapi.com/?i=" + imdbId + "&apikey=" + apiKey;

                            $.ajax({
                                'async': true,
                                'url': apiUrl,
                                'dataType': "json",
                                'success': function (omdbData) {
                                    var imdbVal = "N/A";
                                    if (omdbData.Ratings && omdbData.Ratings.length > 0 && omdbData.Ratings[0].Value) {
                                        imdbVal = omdbData.Ratings[0].Value;
                                    } else if (omdbData.imdbRating) {
                                        imdbVal = omdbData.imdbRating;
                                    }
                                    finalizePopup('<div id="imdb_rating">' + imdbVal + '</div>');
                                },
                                'error': function () {
                                    finalizePopup("");
                                }
                            });
                        } else {
                            finalizePopup("");
                        }
                    } else {
                        return false;
                    }
                }
            });
        }

        function fillUpMoviePopup(content, e) {
            $('<div class="movie-tooltip">' + content + '</div>').appendTo('body').fadeIn('fast');
            $('div.movie-tooltip').css({
                'top': e.pageY - ($('div.movie-tooltip').height() / 2) - 5,
                'left': e.pageX + 15
            });
        }

        function createMoviePopup(e) {
            var movie_link = $(this).attr('href');
            var movie_link_prefix = "";

            if (movie_link.match("^https://www.csfd.cz/")) {
                movie_link_prefix = "";
            } else {
                movie_link_prefix = "https://www.csfd.cz";
            }

            // Normalize subpage/query links (e.g. /film/123-slug/recenze/?review=456) to base movie URL
            var base_movie_match = movie_link.match(/^(?:https:\/\/www\.csfd\.cz)?(\/film\/[^/?#]+\/)/);
            if (base_movie_match) {
                movie_link = base_movie_match[1];
                movie_link_prefix = "https://www.csfd.cz";
            }

            var urls = [
                movie_link_prefix + movie_link + "filmoteka/",
                movie_link_prefix + movie_link + "bazar/",
                movie_link_prefix + movie_link + "recenze/?type=film/",
                movie_link_prefix + movie_link + "zajimavosti/?type=related",
                movie_link_prefix + movie_link + "zajimavosti/?type=film",
                movie_link_prefix + movie_link + "zajimavosti/",
                movie_link_prefix + movie_link + "videa/?type=9",
                movie_link_prefix + movie_link + "videa/?type=5",
                movie_link_prefix + movie_link + "videa/?type=4",
                movie_link_prefix + movie_link + "videa/?type=3",
                movie_link_prefix + movie_link + "videa/?type=2",
                movie_link_prefix + movie_link + "galerie/?type=4",
                movie_link_prefix + movie_link + "galerie/?type=3",
                movie_link_prefix + movie_link + "galerie/?type=1",
                movie_link_prefix + movie_link + "videa/",
                movie_link_prefix + movie_link + "diskuze/",
                movie_link_prefix + movie_link + "galerie/",
                movie_link_prefix + movie_link + "recenze/",
                movie_link_prefix + movie_link
            ];

            // check the cache
            var cache;
            var content;
            $.when(retrieveFromCache(CacheType.MOVIE, getCsfdIdFromUrl(urls[urls.length - 1]))).then(function (result) {
                cache = result;
                if (typeof cache != 'undefined' && cache != null && cache.tooltipContent != null && cache.tooltipContent.indexOf('data-tooltip-ver="3"') !== -1) {
                    content = cache.tooltipContent;
                    fillUpMoviePopup(content, e);
                } else {
                    // if the movie is not yet stored in cache
                    tryGetMovieProfile(urls, urls.length - 1, e);
                }
            });

            $(this).bind('mousemove', function (e) {
                $('div.movie-tooltip').css({
                    'top': e.pageY - ($('div.movie-tooltip').height() / 2) - 5,
                    'left': e.pageX + 15
                });
            });
        }

        function tryGetMovieProfile(urls, i, e) {
            $.when(getMovieProfile(urls[i], e)).then(function (result) {
                if (typeof result.redirect == 'undefined') {
                    i = 0;
                    return;
                } else {
                    i--;
                    if (i >= 0) {
                        tryGetMovieProfile(urls, i, e);
                    } else {
                        return;
                    }
                }
            });
        }

        function destroyMoviePopup() {
            $('div.movie-tooltip').remove();
        }

        $('[rel=movie-info]').hoverIntent({
            over: createMoviePopup,
            out: destroyMoviePopup,
            interval: 400, // delay before 'over'
            timeout: 200 // delay before 'out'
        });

        // Invalidate cached movie tooltip when the user changes or removes their rating on a movie page
        $(document).on('click', '.my-rating .stars-rating a, .my-rating .stars-rating .star, .my-rating .stars-rating .trash, .my-rating a[href*="rating"]', function () {
            var currentMovieId = getCsfdIdFromUrl(window.location.href);
            if (currentMovieId && chrome.runtime && chrome.runtime.id) {
                chrome.storage.local.get('movies', function (result) {
                    if (result && result.movies && result.movies[currentMovieId]) {
                        result.movies[currentMovieId].tooltipContent = null;
                        chrome.storage.local.set({ 'movies': result.movies });
                    }
                });
            }
        });

    });
})();